from __future__ import annotations

import asyncio
import hashlib

import pytest

from qae_memory import (
    MemoryAuditEvent,
    MemoryConflictError,
    MemoryProvenance,
    MemoryQuery,
    MemoryRecord,
    MemoryScope,
    MemoryValidationError,
    SQLiteMemoryStore,
    memory_record_from_payload,
    memory_record_to_payload,
)


class AuditCollector:
    def __init__(self) -> None:
        self.events: list[MemoryAuditEvent] = []

    async def record(self, event: MemoryAuditEvent) -> None:
        self.events.append(event)


def make_record(
    record_id: str = "memory-1",
    *,
    scope: MemoryScope | None = None,
    content: str = "Python memory retrieval and durable storage",
    expires_at_ms: int | None = None,
    tags: tuple[str, ...] | list[str] | None = None,
) -> MemoryRecord:
    return MemoryRecord(
        id=record_id,
        scope=scope or MemoryScope("tenant-a", "agent-a", "goal-a", "user-a"),
        role="assistant",
        content=content,
        created_at_ms=1_000,
        importance=0.8,
        provenance=MemoryProvenance(
            source="conversation", trust="user", observed_at_ms=1_000,
            source_id="message-7",
        ),
        metadata={"origin": "test", "verified": True},
        tags=tags if tags is not None else ("python", "memory"),
        expires_at_ms=expires_at_ms,
    )


@pytest.mark.asyncio
async def test_sqlite_memory_persists_across_store_instances(tmp_path):
    database = tmp_path / "memory.sqlite3"
    await SQLiteMemoryStore(database).add(make_record())

    hits = await SQLiteMemoryStore(database).search(
        MemoryQuery(MemoryScope("tenant-a", "agent-a", "goal-a", "user-a"), "Python")
    )

    assert len(hits) == 1
    assert hits[0].record.id == "memory-1"
    assert hits[0].record.provenance.source_id == "message-7"
    assert hits[0].record.metadata == {"origin": "test", "verified": True}


@pytest.mark.asyncio
async def test_scope_isolation_includes_tenant_agent_goal_and_user(tmp_path):
    store = SQLiteMemoryStore(tmp_path / "memory.sqlite3")
    await store.add(make_record())
    await store.add(
        make_record("memory-2", scope=MemoryScope("tenant-b", "agent-a", "goal-a", "user-a"))
    )
    await store.add(
        make_record("memory-3", scope=MemoryScope("tenant-a", "agent-b", "goal-a", "user-a"))
    )
    await store.add(
        make_record("memory-4", scope=MemoryScope("tenant-a", "agent-a", "goal-b", "user-a"))
    )
    await store.add(
        make_record("memory-5", scope=MemoryScope("tenant-a", "agent-a", "goal-a", "user-b"))
    )

    hits = await store.search(
        MemoryQuery(MemoryScope("tenant-a", "agent-a", "goal-a", "user-a"), "Python")
    )

    assert [hit.record.id for hit in hits] == ["memory-1"]


@pytest.mark.asyncio
async def test_search_requires_all_requested_tags_and_respects_threshold(tmp_path):
    store = SQLiteMemoryStore(tmp_path / "memory.sqlite3")
    await store.add(make_record())

    tagged = await store.search(
        MemoryQuery(
            MemoryScope("tenant-a", "agent-a", "goal-a", "user-a"),
            "Python memory", tags=("python", "memory"),
        )
    )
    missing_tag = await store.search(
        MemoryQuery(
            MemoryScope("tenant-a", "agent-a", "goal-a", "user-a"),
            "Python", tags=("python", "missing"),
        )
    )
    threshold = await store.search(
        MemoryQuery(
            MemoryScope("tenant-a", "agent-a", "goal-a", "user-a"),
            "Python", min_score=0.99,
        )
    )

    assert len(tagged) == 1
    assert missing_tag == []
    assert threshold == []


@pytest.mark.asyncio
async def test_expired_records_are_hidden_then_purgeable(tmp_path):
    store = SQLiteMemoryStore(tmp_path / "memory.sqlite3")
    await store.add(make_record(expires_at_ms=2_000))
    scope = MemoryScope("tenant-a", "agent-a", "goal-a", "user-a")

    hidden = await store.search(MemoryQuery(scope, "Python"))
    visible = await store.search(MemoryQuery(scope, "Python", include_expired=True))
    deleted = await store.purge_expired(now_ms=2_000)

    assert hidden == []
    assert len(visible) == 1
    assert deleted == 1
    assert await store.search(MemoryQuery(scope, "Python", include_expired=True)) == []


@pytest.mark.asyncio
async def test_delete_requires_exact_scope_and_scope_deletion_is_bounded(tmp_path):
    store = SQLiteMemoryStore(tmp_path / "memory.sqlite3")
    await store.add(make_record())
    correct = MemoryScope("tenant-a", "agent-a", "goal-a", "user-a")
    wrong = MemoryScope("tenant-b", "agent-a", "goal-a", "user-a")

    assert await store.delete("memory-1", wrong) is False
    assert await store.delete_scope(wrong) == 0
    assert await store.delete("memory-1", correct) is True


@pytest.mark.asyncio
async def test_audit_records_scope_and_hash_without_raw_query(tmp_path):
    audit = AuditCollector()
    store = SQLiteMemoryStore(tmp_path / "memory.sqlite3", audit_sink=audit)
    scope = MemoryScope("tenant-a", "agent-a", "goal-a", "user-a")
    await store.add(make_record())

    await store.search(MemoryQuery(scope, "private search phrase"))

    event = audit.events[-1]
    assert event.action == "retrieve"
    assert event.scope == scope
    assert event.record_ids == ("memory-1",)
    assert event.query_sha256 == hashlib.sha256(
        b"private search phrase"
    ).hexdigest()
    assert not hasattr(event, "query")


@pytest.mark.asyncio
async def test_duplicate_record_id_fails_without_overwriting_existing_data(tmp_path):
    store = SQLiteMemoryStore(tmp_path / "memory.sqlite3")
    await store.add(make_record())
    with pytest.raises(MemoryConflictError):
        await store.add(make_record(content="replacement"))

    hits = await store.search(
        MemoryQuery(MemoryScope("tenant-a", "agent-a", "goal-a", "user-a"), "Python")
    )
    assert hits[0].record.content == "Python memory retrieval and durable storage"


def test_memory_scope_requires_explicit_tenant_agent_and_goal():
    with pytest.raises(MemoryValidationError):
        MemoryScope("", "agent-a", "goal-a")


def test_memory_record_rejects_non_json_and_non_finite_metadata():
    with pytest.raises(MemoryValidationError):
        MemoryRecord(
            id="bad",
            scope=MemoryScope("tenant-a", "agent-a", "goal-a"),
            role="assistant",
            content="bad metadata",
            created_at_ms=1,
            importance=0.5,
            provenance=MemoryProvenance("test", "system", 1),
            metadata={"invalid": object()},
        )


def test_memory_contract_rejects_invalid_provenance_and_expiry():
    with pytest.raises(MemoryValidationError):
        MemoryProvenance("tool", "unknown", 1)
    with pytest.raises(MemoryValidationError):
        MemoryRecord(
            id="bad",
            scope=MemoryScope("tenant-a", "agent-a", "goal-a"),
            role="assistant",
            content="expired before created",
            created_at_ms=10,
            importance=0.5,
            provenance=MemoryProvenance("test", "system", 10),
            expires_at_ms=10,
        )


def test_sqlite_memory_requires_a_persistent_path(tmp_path):
    with pytest.raises(ValueError):
        SQLiteMemoryStore(":memory:")
    with pytest.raises(ValueError):
        SQLiteMemoryStore("")



def test_memory_wire_payload_round_trips_scope_and_provenance():
    original = make_record()
    payload = memory_record_to_payload(original)

    restored = memory_record_from_payload(payload)

    assert restored == original
    assert payload["schema_version"] == 1
    assert payload["scope"]["goal_id"] == "goal-a"
    assert payload["provenance"]["source_id"] == "message-7"


@pytest.mark.parametrize("version", [0, 2, True, 1.0, "1"])
def test_memory_wire_payload_rejects_unsupported_schema_versions(version):
    payload = memory_record_to_payload(make_record())
    payload["schema_version"] = version

    with pytest.raises(MemoryValidationError):
        memory_record_from_payload(payload)


def test_memory_wire_payload_rejects_unknown_and_missing_fields():
    payload = memory_record_to_payload(make_record())
    payload["unexpected"] = "must not be ignored"
    with pytest.raises(MemoryValidationError):
        memory_record_from_payload(payload)

    payload = memory_record_to_payload(make_record())
    del payload["provenance"]
    with pytest.raises(MemoryValidationError):
        memory_record_from_payload(payload)


def test_memory_wire_payload_rejects_scope_or_provenance_shape_changes():
    payload = memory_record_to_payload(make_record())
    payload["scope"]["tenant_id"] = ""
    with pytest.raises(MemoryValidationError):
        memory_record_from_payload(payload)

    payload = memory_record_to_payload(make_record())
    payload["provenance"]["trust"] = "untrusted-unknown"
    with pytest.raises(MemoryValidationError):
        memory_record_from_payload(payload)


def test_memory_contract_rejects_boolean_and_string_numeric_values():
    with pytest.raises(MemoryValidationError):
        MemoryQuery(MemoryScope("tenant-a", "agent-a", "goal-a"), "test", min_score=True)
    with pytest.raises(MemoryValidationError):
        MemoryRecord(
            id="bad",
            scope=MemoryScope("tenant-a", "agent-a", "goal-a"),
            role="assistant",
            content="bad importance",
            created_at_ms=1,
            importance=True,
            provenance=MemoryProvenance("test", "system", 1),
        )



@pytest.mark.asyncio
async def test_add_emits_store_audit_event_after_persistence(tmp_path):
    audit = AuditCollector()
    database = tmp_path / "memory.sqlite3"
    store = SQLiteMemoryStore(database, audit_sink=audit)
    record = make_record()

    await store.add(record)

    assert audit.events == [
        MemoryAuditEvent("store", record.scope, audit.events[0].occurred_at_ms, (record.id,))
    ]
    persisted = await SQLiteMemoryStore(database).search(
        MemoryQuery(record.scope, "Python")
    )
    assert [hit.record.id for hit in persisted] == [record.id]


@pytest.mark.asyncio
async def test_store_audit_failure_is_visible_but_does_not_rollback_persisted_record(tmp_path):
    class FailingAudit:
        async def record(self, event):
            raise OSError("audit unavailable")

    database = tmp_path / "memory.sqlite3"
    store = SQLiteMemoryStore(database, audit_sink=FailingAudit())
    record = make_record()

    with pytest.raises(OSError, match="audit unavailable"):
        await store.add(record)

    hits = await SQLiteMemoryStore(database).search(
        MemoryQuery(record.scope, "Python")
    )
    assert [hit.record.id for hit in hits] == [record.id]


@pytest.mark.asyncio
async def test_purge_expired_audits_exact_deleted_ids(tmp_path):
    audit = AuditCollector()
    store = SQLiteMemoryStore(tmp_path / "memory.sqlite3", audit_sink=audit)
    scope = MemoryScope("tenant-a", "agent-a", "goal-a", "user-a")
    await store.add(make_record("expired-b", scope=scope, expires_at_ms=2_000))
    await store.add(make_record("expired-a", scope=scope, expires_at_ms=2_000))
    await store.add(make_record("still-live", scope=scope, expires_at_ms=3_000))

    deleted = await store.purge_expired(now_ms=2_000)

    assert deleted == 2
    event = audit.events[-1]
    assert event.action == "purge_expired"
    assert event.scope is None
    assert event.record_ids == ("expired-a", "expired-b")


@pytest.mark.asyncio
async def test_purge_audit_failure_is_visible_after_expired_records_are_deleted(tmp_path):
    class FailingAudit:
        async def record(self, event):
            raise OSError("audit unavailable")

    database = tmp_path / "memory.sqlite3"
    seed = SQLiteMemoryStore(database)
    record = make_record(expires_at_ms=2_000)
    await seed.add(record)
    store = SQLiteMemoryStore(database, audit_sink=FailingAudit())

    with pytest.raises(OSError, match="audit unavailable"):
        await store.purge_expired(now_ms=2_000)

    assert await seed.search(MemoryQuery(record.scope, "Python", include_expired=True)) == []


def test_memory_metadata_is_deeply_immutable_and_detached():
    source = {"nested": {"items": ["before"]}}
    record = MemoryRecord(
        id="immutable", scope=MemoryScope("tenant-a", "agent-a", "goal-a"),
        role="assistant", content="immutable metadata", created_at_ms=1,
        importance=0.5, provenance=MemoryProvenance("test", "system", 1),
        metadata=source,
    )
    source["nested"]["items"].append("after")
    assert record.metadata["nested"]["items"] == ("before",)
    with pytest.raises(TypeError):
        record.metadata["nested"]["new"] = True
    with pytest.raises(AttributeError):
        record.metadata["nested"]["items"].append("blocked")
    payload = memory_record_to_payload(record)
    payload["metadata"]["nested"]["items"].append("wire-only")
    assert record.metadata["nested"]["items"] == ("before",)


def test_memory_record_snapshots_mutable_tags_input():
    source_tags = ["important", "project"]
    record = make_record(tags=source_tags)
    source_tags.append("mutated")
    assert record.tags == ("important", "project")
    assert isinstance(record.tags, tuple)


def test_memory_query_snapshots_mutable_tags_input():
    source_tags = ["important"]
    query = MemoryQuery(MemoryScope("tenant-a", "agent-a", "goal-a"), "test", tags=source_tags)
    source_tags.append("mutated")
    assert query.tags == ("important",)
    assert isinstance(query.tags, tuple)


@pytest.mark.asyncio
async def test_concurrent_memory_writes_remain_isolated_by_full_scope(tmp_path):
    store = SQLiteMemoryStore(tmp_path / "concurrent-memory.sqlite3")
    scopes = [
        MemoryScope(f"tenant-{index}", "agent", "goal", f"user-{index}")
        for index in range(4)
    ]
    records = [
        make_record(
            f"scope-{scope_index}-record-{record_index}",
            scope=scope,
            content=f"isolated marker tenant{scope_index} record{record_index}",
        )
        for scope_index, scope in enumerate(scopes)
        for record_index in range(6)
    ]

    await asyncio.gather(*(store.add(record) for record in records))
    results = await asyncio.gather(*(
        store.search(MemoryQuery(scope, "isolated marker", limit=10)) for scope in scopes
    ))

    assert [[hit.record.id for hit in hits] for hits in results] == [
        [f"scope-{index}-record-{record}" for record in range(6)]
        for index in range(4)
    ]
