"""Scoped, provenance-aware memory contracts and a durable local SQLite adapter.

The TypeScript @quoravel/ai-memory package remains the canonical host package.
This module is a Python-side adapter boundary, not a replacement for its
embedding, vector-store, or RAG implementations.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import math
import re
import sqlite3
import time
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from types import MappingProxyType
from typing import Any, Protocol


class MemoryErrorBase(Exception):
    """Base error for memory contract and persistence failures."""


class MemoryValidationError(MemoryErrorBase, ValueError):
    """Raised when a memory record or query violates the contract."""


class MemoryConflictError(MemoryErrorBase):
    """Raised when a record ID already exists with immutable content."""


@dataclass(frozen=True, slots=True)
class MemoryScope:
    tenant_id: str
    agent_id: str
    goal_id: str
    user_id: str | None = None

    def __post_init__(self) -> None:
        for name in ("tenant_id", "agent_id", "goal_id"):
            value = getattr(self, name)
            if not isinstance(value, str) or not value.strip():
                raise MemoryValidationError(f"{name} must be a non-empty string")
        if self.user_id is not None and (
            not isinstance(self.user_id, str) or not self.user_id.strip()
        ):
            raise MemoryValidationError("user_id must be a non-empty string or None")


@dataclass(frozen=True, slots=True)
class MemoryProvenance:
    source: str
    trust: str
    observed_at_ms: int
    source_id: str | None = None

    def __post_init__(self) -> None:
        if not isinstance(self.source, str) or not self.source.strip():
            raise MemoryValidationError("provenance source must be non-empty")
        if self.trust not in {"user", "agent", "tool", "system", "external"}:
            raise MemoryValidationError("unsupported provenance trust level")
        if isinstance(self.observed_at_ms, bool) or not isinstance(
            self.observed_at_ms, int
        ) or self.observed_at_ms < 0:
            raise MemoryValidationError("observed_at_ms must be a non-negative integer")
        if self.source_id is not None and (
            not isinstance(self.source_id, str) or not self.source_id.strip()
        ):
            raise MemoryValidationError("source_id must be a non-empty string or None")


@dataclass(frozen=True, slots=True)
class MemoryRecord:
    id: str
    scope: MemoryScope
    role: str
    content: str
    created_at_ms: int
    importance: float
    provenance: MemoryProvenance
    metadata: Mapping[str, Any] = field(default_factory=dict)
    tags: tuple[str, ...] = ()
    expires_at_ms: int | None = None

    def __post_init__(self) -> None:
        if not isinstance(self.id, str) or not self.id.strip():
            raise MemoryValidationError("memory id must be non-empty")
        if self.role not in {"system", "user", "assistant", "tool"}:
            raise MemoryValidationError("unsupported memory role")
        if not isinstance(self.content, str):
            raise MemoryValidationError("memory content must be a string")
        if isinstance(self.created_at_ms, bool) or not isinstance(
            self.created_at_ms, int
        ) or self.created_at_ms < 0:
            raise MemoryValidationError("created_at_ms must be a non-negative integer")
        if (
            isinstance(self.importance, bool)
            or not isinstance(self.importance, (int, float))
            or not math.isfinite(self.importance)
        ):
            raise MemoryValidationError("importance must be a finite number")
        if not 0 <= self.importance <= 1:
            raise MemoryValidationError("importance must be between 0 and 1")
        if self.expires_at_ms is not None and (
            isinstance(self.expires_at_ms, bool)
            or not isinstance(self.expires_at_ms, int)
            or self.expires_at_ms <= self.created_at_ms
        ):
            raise MemoryValidationError("expires_at_ms must be later than creation")
        if not isinstance(self.scope, MemoryScope):
            raise MemoryValidationError("scope must be a MemoryScope")
        if not isinstance(self.provenance, MemoryProvenance):
            raise MemoryValidationError("provenance must be a MemoryProvenance")
        if not isinstance(self.metadata, Mapping):
            raise MemoryValidationError("metadata must be a JSON object")
        if not isinstance(self.tags, (tuple, list)) or any(
            not isinstance(tag, str) or not tag.strip() for tag in self.tags
        ):
            raise MemoryValidationError("tags must contain non-empty strings")
        normalized = json.loads(_json_dumps(self.metadata))
        object.__setattr__(self, "metadata", _freeze_json(normalized))
        object.__setattr__(self, "tags", tuple(self.tags))


@dataclass(frozen=True, slots=True)
class MemoryQuery:
    scope: MemoryScope
    text: str
    limit: int = 5
    min_score: float = 0.0
    tags: tuple[str, ...] = ()
    include_expired: bool = False

    def __post_init__(self) -> None:
        if not isinstance(self.text, str):
            raise MemoryValidationError("query text must be a string")
        if isinstance(self.limit, bool) or not isinstance(self.limit, int) or self.limit < 0:
            raise MemoryValidationError("limit must be a non-negative integer")
        if (
            isinstance(self.min_score, bool)
            or not isinstance(self.min_score, (int, float))
            or not math.isfinite(self.min_score)
        ):
            raise MemoryValidationError("min_score must be a finite number")
        if not 0 <= self.min_score <= 1:
            raise MemoryValidationError("min_score must be between 0 and 1")
        if not isinstance(self.tags, (tuple, list)) or any(
            not isinstance(tag, str) or not tag.strip() for tag in self.tags
        ):
            raise MemoryValidationError("query tags must be non-empty strings")
        object.__setattr__(self, "tags", tuple(self.tags))


@dataclass(frozen=True, slots=True)
class MemoryHit:
    record: MemoryRecord
    score: float


@dataclass(frozen=True, slots=True)
class MemoryAuditEvent:
    action: str
    scope: MemoryScope | None
    occurred_at_ms: int
    record_ids: tuple[str, ...] = ()
    query_sha256: str | None = None


class MemoryAuditSink(Protocol):
    async def record(self, event: MemoryAuditEvent) -> None: ...


class MemoryStore(Protocol):
    async def add(self, record: MemoryRecord) -> None: ...

    async def search(self, query: MemoryQuery) -> list[MemoryHit]: ...

    async def delete(self, record_id: str, scope: MemoryScope) -> bool: ...

    async def delete_scope(self, scope: MemoryScope) -> int: ...

    async def purge_expired(self, *, now_ms: int | None = None) -> int: ...



MEMORY_SCHEMA_VERSION = 1


def memory_record_to_payload(record: MemoryRecord) -> dict[str, Any]:
    """Serialize a record into the versioned Python/host bridge wire shape."""
    if not isinstance(record, MemoryRecord):
        raise TypeError("record must be a MemoryRecord")
    return {
        "schema_version": MEMORY_SCHEMA_VERSION,
        "id": record.id,
        "scope": {
            "tenant_id": record.scope.tenant_id,
            "agent_id": record.scope.agent_id,
            "goal_id": record.scope.goal_id,
            "user_id": record.scope.user_id,
        },
        "role": record.role,
        "content": record.content,
        "created_at_ms": record.created_at_ms,
        "importance": record.importance,
        "provenance": {
            "source": record.provenance.source,
            "trust": record.provenance.trust,
            "observed_at_ms": record.provenance.observed_at_ms,
            "source_id": record.provenance.source_id,
        },
        "metadata": _thaw_json(record.metadata),
        "tags": list(record.tags),
        "expires_at_ms": record.expires_at_ms,
    }


def memory_record_from_payload(payload: Any) -> MemoryRecord:
    """Strictly deserialize schema-v1 memory; reject unknown or missing fields."""
    expected = {
        "schema_version", "id", "scope", "role", "content", "created_at_ms",
        "importance", "provenance", "metadata", "tags", "expires_at_ms",
    }
    if not isinstance(payload, dict) or set(payload) != expected:
        raise MemoryValidationError("memory payload fields do not match schema v1")
    if (
        isinstance(payload["schema_version"], bool)
        or not isinstance(payload["schema_version"], int)
        or payload["schema_version"] != MEMORY_SCHEMA_VERSION
    ):
        raise MemoryValidationError("unsupported memory schema version")
    scope = payload["scope"]
    if not isinstance(scope, dict) or set(scope) != {
        "tenant_id", "agent_id", "goal_id", "user_id"
    }:
        raise MemoryValidationError("memory scope fields do not match schema v1")
    provenance = payload["provenance"]
    if not isinstance(provenance, dict) or set(provenance) != {
        "source", "trust", "observed_at_ms", "source_id"
    }:
        raise MemoryValidationError("memory provenance fields do not match schema v1")
    if not isinstance(payload["metadata"], dict):
        raise MemoryValidationError("memory metadata must be a JSON object")
    if not isinstance(payload["tags"], list):
        raise MemoryValidationError("memory tags must be a JSON array")
    try:
        return MemoryRecord(
            id=payload["id"],
            scope=MemoryScope(**scope),
            role=payload["role"],
            content=payload["content"],
            created_at_ms=payload["created_at_ms"],
            importance=payload["importance"],
            provenance=MemoryProvenance(**provenance),
            metadata=payload["metadata"],
            tags=tuple(payload["tags"]),
            expires_at_ms=payload["expires_at_ms"],
        )
    except (TypeError, ValueError) as error:
        if isinstance(error, MemoryValidationError):
            raise
        raise MemoryValidationError("invalid memory payload values") from error

def _freeze_json(value: Any) -> Any:
    if isinstance(value, dict):
        return MappingProxyType({key: _freeze_json(item) for key, item in value.items()})
    if isinstance(value, list):
        return tuple(_freeze_json(item) for item in value)
    return value


def _thaw_json(value: Any) -> Any:
    if isinstance(value, Mapping):
        return {key: _thaw_json(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_thaw_json(item) for item in value]
    return value


def _json_dumps(value: Any) -> str:
    try:
        return json.dumps(
            _thaw_json(value), ensure_ascii=False, sort_keys=True, separators=(",", ":"),
            allow_nan=False,
        )
    except (TypeError, ValueError) as error:
        raise MemoryValidationError("memory metadata must be finite JSON data") from error


def _scope_values(scope: MemoryScope) -> tuple[str, str, str, str | None]:
    return scope.tenant_id, scope.agent_id, scope.goal_id, scope.user_id


def _tokens(text: str) -> set[str]:
    return {token for token in re.findall(r"[^\W_]+", text.casefold()) if len(token) > 1}


def _record_from_row(row: Sequence[Any]) -> MemoryRecord:
    metadata = json.loads(row[9])
    tags = tuple(json.loads(row[10]))
    provenance_data = json.loads(row[11])
    return MemoryRecord(
        id=row[0],
        scope=MemoryScope(
            tenant_id=row[1], agent_id=row[2], goal_id=row[3], user_id=row[4]
        ),
        role=row[5],
        content=row[6],
        created_at_ms=row[7],
        importance=row[8],
        metadata=metadata,
        tags=tags,
        provenance=MemoryProvenance(**provenance_data),
        expires_at_ms=row[12],
    )


class SQLiteMemoryStore:
    """Local durable store; each operation uses a short-lived SQLite connection."""

    def __init__(self, database: str | Path, *, audit_sink: MemoryAuditSink | None = None):
        self.database = str(database)
        if self.database == ":memory:":
            raise ValueError("SQLiteMemoryStore requires a persistent database path")
        if not self.database.strip():
            raise ValueError("database path must be non-empty")
        self.audit_sink = audit_sink
        Path(self.database).expanduser().resolve().parent.mkdir(
            parents=True, exist_ok=True
        )
        self._initialize()

    def _connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(self.database, timeout=10.0)
        connection.execute("PRAGMA busy_timeout = 10000")
        return connection

    def _initialize(self) -> None:
        with self._connect() as connection:
            connection.execute("PRAGMA journal_mode = WAL")
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS qae_memory (
                    id TEXT PRIMARY KEY,
                    tenant_id TEXT NOT NULL,
                    agent_id TEXT NOT NULL,
                    goal_id TEXT NOT NULL,
                    user_id TEXT,
                    role TEXT NOT NULL,
                    content TEXT NOT NULL,
                    created_at_ms INTEGER NOT NULL,
                    importance REAL NOT NULL,
                    metadata_json TEXT NOT NULL,
                    tags_json TEXT NOT NULL,
                    provenance_json TEXT NOT NULL,
                    expires_at_ms INTEGER
                )
                """
            )
            connection.execute(
                """
                CREATE INDEX IF NOT EXISTS qae_memory_scope_idx
                ON qae_memory (tenant_id, agent_id, goal_id, user_id)
                """
            )

    def _add_sync(self, record: MemoryRecord) -> None:
        provenance = {
            "source": record.provenance.source,
            "trust": record.provenance.trust,
            "observed_at_ms": record.provenance.observed_at_ms,
            "source_id": record.provenance.source_id,
        }
        try:
            with self._connect() as connection:
                connection.execute(
                    """
                    INSERT INTO qae_memory VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        record.id, *_scope_values(record.scope), record.role,
                        record.content, record.created_at_ms, record.importance,
                        _json_dumps(record.metadata), _json_dumps(list(record.tags)),
                        _json_dumps(provenance), record.expires_at_ms,
                    ),
                )
        except sqlite3.IntegrityError as error:
            raise MemoryConflictError(f"memory record {record.id!r} already exists") from error

    async def add(self, record: MemoryRecord) -> None:
        if not isinstance(record, MemoryRecord):
            raise TypeError("record must be a MemoryRecord")
        await asyncio.to_thread(self._add_sync, record)
        if self.audit_sink is not None:
            await self.audit_sink.record(
                MemoryAuditEvent(
                    action="store",
                    scope=record.scope,
                    occurred_at_ms=time.time_ns() // 1_000_000,
                    record_ids=(record.id,),
                )
            )

    def _search_sync(self, query: MemoryQuery, now_ms: int) -> list[MemoryHit]:
        tenant_id, agent_id, goal_id, user_id = _scope_values(query.scope)
        with self._connect() as connection:
            rows = connection.execute(
                """
                SELECT * FROM qae_memory
                WHERE tenant_id = ? AND agent_id = ? AND goal_id = ?
                  AND user_id IS ?
                  AND (? = 1 OR expires_at_ms IS NULL OR expires_at_ms > ?)
                ORDER BY created_at_ms DESC, id ASC
                """,
                (
                    tenant_id, agent_id, goal_id, user_id,
                    int(query.include_expired), now_ms,
                ),
            ).fetchall()
        query_tokens = _tokens(query.text)
        hits: list[MemoryHit] = []
        for row in rows:
            record = _record_from_row(row)
            if query.tags and not set(query.tags).issubset(record.tags):
                continue
            record_tokens = _tokens(record.content)
            overlap = (
                len(query_tokens & record_tokens) / len(query_tokens)
                if query_tokens else 0.0
            )
            score = 0.7 * overlap + 0.3 * record.importance
            if score >= query.min_score:
                hits.append(MemoryHit(record, score))
        hits.sort(key=lambda hit: (-hit.score, -hit.record.created_at_ms, hit.record.id))
        return hits[:query.limit]

    async def search(self, query: MemoryQuery) -> list[MemoryHit]:
        if not isinstance(query, MemoryQuery):
            raise TypeError("query must be a MemoryQuery")
        now_ms = time.time_ns() // 1_000_000
        hits = await asyncio.to_thread(self._search_sync, query, now_ms)
        if self.audit_sink is not None:
            await self.audit_sink.record(
                MemoryAuditEvent(
                    action="retrieve",
                    scope=query.scope,
                    occurred_at_ms=now_ms,
                    record_ids=tuple(hit.record.id for hit in hits),
                    query_sha256=hashlib.sha256(query.text.encode("utf-8")).hexdigest(),
                )
            )
        return hits

    def _delete_sync(self, record_id: str, scope: MemoryScope) -> bool:
        with self._connect() as connection:
            cursor = connection.execute(
                """
                DELETE FROM qae_memory
                WHERE id = ? AND tenant_id = ? AND agent_id = ?
                  AND goal_id = ? AND user_id IS ?
                """,
                (record_id, *_scope_values(scope)),
            )
            return cursor.rowcount == 1

    async def delete(self, record_id: str, scope: MemoryScope) -> bool:
        if not isinstance(record_id, str) or not record_id.strip():
            raise MemoryValidationError("record_id must be non-empty")
        deleted = await asyncio.to_thread(self._delete_sync, record_id, scope)
        if deleted and self.audit_sink is not None:
            await self.audit_sink.record(
                MemoryAuditEvent("delete", scope, time.time_ns() // 1_000_000, (record_id,))
            )
        return deleted

    def _delete_scope_sync(self, scope: MemoryScope) -> int:
        with self._connect() as connection:
            cursor = connection.execute(
                """
                DELETE FROM qae_memory
                WHERE tenant_id = ? AND agent_id = ? AND goal_id = ? AND user_id IS ?
                """,
                _scope_values(scope),
            )
            return cursor.rowcount

    async def delete_scope(self, scope: MemoryScope) -> int:
        deleted = await asyncio.to_thread(self._delete_scope_sync, scope)
        if deleted and self.audit_sink is not None:
            await self.audit_sink.record(
                MemoryAuditEvent("delete_scope", scope, time.time_ns() // 1_000_000)
            )
        return deleted

    def _purge_expired_sync(self, now_ms: int) -> tuple[str, ...]:
        with self._connect() as connection:
            rows = connection.execute(
                """
                SELECT id FROM qae_memory
                WHERE expires_at_ms IS NOT NULL AND expires_at_ms <= ?
                ORDER BY id ASC
                """,
                (now_ms,),
            ).fetchall()
            record_ids = tuple(row[0] for row in rows)
            if record_ids:
                connection.execute(
                    "DELETE FROM qae_memory WHERE expires_at_ms IS NOT NULL AND expires_at_ms <= ?",
                    (now_ms,),
                )
            return record_ids

    async def purge_expired(self, *, now_ms: int | None = None) -> int:
        timestamp = time.time_ns() // 1_000_000 if now_ms is None else now_ms
        if isinstance(timestamp, bool) or not isinstance(timestamp, int) or timestamp < 0:
            raise MemoryValidationError("now_ms must be a non-negative integer")
        record_ids = await asyncio.to_thread(self._purge_expired_sync, timestamp)
        if record_ids and self.audit_sink is not None:
            await self.audit_sink.record(
                MemoryAuditEvent(
                    action="purge_expired",
                    scope=None,
                    occurred_at_ms=timestamp,
                    record_ids=record_ids,
                )
            )
        return len(record_ids)


__all__ = [
    "MemoryAuditEvent", "MemoryAuditSink", "MemoryConflictError", "MemoryHit",
    "MemoryProvenance", "MemoryQuery", "MemoryRecord", "MemoryScope",
    "MEMORY_SCHEMA_VERSION", "MemoryStore", "MemoryValidationError",
    "SQLiteMemoryStore", "memory_record_from_payload", "memory_record_to_payload",
]
