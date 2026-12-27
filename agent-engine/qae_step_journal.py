"""SQLite write-ahead journal for autonomous step execution.

A started intent is never silently replayed: the previous worker may have
performed an external side effect before crashing.
"""
from __future__ import annotations

import asyncio
import json
import math
import sqlite3
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Literal


@dataclass(frozen=True, slots=True)
class StepJournalEntry:
    goal_id: str
    iteration: int
    step_id: str
    description: str
    agent_name: str
    idempotency_key: str
    status: Literal["started", "completed", "failed"]
    result: Mapping[str, Any] | None = None
    created: bool = False


class StepJournalError(RuntimeError):
    """Base error for durable step journal failures."""


class StepJournalConflictError(StepJournalError):
    """An existing step intent or immutable result conflicts with this write."""


class UnresolvedStepIntentError(StepJournalError):
    """A step started previously but has no durable result to recover."""


class SQLiteStepExecutionJournal:
    """Persistent SQLite journal with atomic intent creation and result settlement."""

    def __init__(self, database: str | Path, *, timeout_seconds: float = 5.0) -> None:
        path = str(database)
        if not path.strip() or path == ":memory:":
            raise ValueError("database must be a persistent SQLite file path")
        if (
            isinstance(timeout_seconds, bool)
            or not isinstance(timeout_seconds, (int, float))
            or not math.isfinite(float(timeout_seconds))
            or timeout_seconds <= 0
        ):
            raise ValueError("timeout_seconds must be a finite positive number")
        self.database = path
        self.timeout_seconds = float(timeout_seconds)

    def _connect(self) -> sqlite3.Connection:
        db = sqlite3.connect(self.database, timeout=self.timeout_seconds)
        db.execute(
            """
            CREATE TABLE IF NOT EXISTS qae_step_journal (
                goal_id TEXT NOT NULL,
                iteration INTEGER NOT NULL CHECK(iteration >= 1),
                step_id TEXT NOT NULL,
                description TEXT NOT NULL,
                agent_name TEXT NOT NULL,
                idempotency_key TEXT NOT NULL UNIQUE,
                status TEXT NOT NULL CHECK(status IN ('started','completed','failed')),
                result_json TEXT,
                PRIMARY KEY(goal_id, iteration, step_id)
            )
            """
        )
        return db

    @staticmethod
    def _entry(row: tuple[Any, ...], *, created: bool = False) -> StepJournalEntry:
        result = None if row[7] is None else json.loads(row[7])
        return StepJournalEntry(
            row[0], int(row[1]), row[2], row[3], row[4], row[5], row[6],
            result, created,
        )

    async def begin(
        self, *, goal_id: str, iteration: int, step_id: str,
        description: str, agent_name: str, idempotency_key: str,
    ) -> StepJournalEntry:
        if not all(isinstance(x, str) and x.strip() for x in (
            goal_id, step_id, description, agent_name, idempotency_key
        )):
            raise ValueError("step journal identity and descriptions must be non-empty strings")
        if isinstance(iteration, bool) or not isinstance(iteration, int) or iteration < 1:
            raise ValueError("iteration must be a positive integer")
        return await asyncio.to_thread(
            self._begin, goal_id, iteration, step_id, description, agent_name, idempotency_key
        )

    def _begin(
        self, goal_id: str, iteration: int, step_id: str,
        description: str, agent_name: str, key: str,
    ) -> StepJournalEntry:
        db = self._connect()
        try:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute(
                "SELECT goal_id,iteration,step_id,description,agent_name,"
                "idempotency_key,status,result_json FROM qae_step_journal "
                "WHERE goal_id=? AND iteration=? AND step_id=?",
                (goal_id, iteration, step_id),
            ).fetchone()
            created = row is None
            if created:
                try:
                    db.execute(
                        "INSERT INTO qae_step_journal "
                        "(goal_id,iteration,step_id,description,agent_name,idempotency_key,status) "
                        "VALUES (?,?,?,?,?,?,'started')",
                        (goal_id, iteration, step_id, description, agent_name, key),
                    )
                except sqlite3.IntegrityError as error:
                    raise StepJournalConflictError(
                        "idempotency key already belongs to another step"
                    ) from error
                row = (goal_id, iteration, step_id, description, agent_name, key, "started", None)
            elif row[3:6] != (description, agent_name, key):
                raise StepJournalConflictError("step identity changed across recovery")
            db.commit()
            return self._entry(row, created=created)
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

    async def complete(
        self, *, goal_id: str, iteration: int, step_id: str,
        result: Mapping[str, Any],
    ) -> StepJournalEntry:
        payload = json.dumps(dict(result), ensure_ascii=False, allow_nan=False, sort_keys=True)
        return await asyncio.to_thread(
            self._complete, goal_id, iteration, step_id, payload
        )

    def _complete(
        self, goal_id: str, iteration: int, step_id: str, payload: str,
    ) -> StepJournalEntry:
        db = self._connect()
        try:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute(
                "SELECT goal_id,iteration,step_id,description,agent_name,"
                "idempotency_key,status,result_json FROM qae_step_journal "
                "WHERE goal_id=? AND iteration=? AND step_id=?",
                (goal_id, iteration, step_id),
            ).fetchone()
            if row is None:
                raise StepJournalConflictError("cannot settle a step without its intent")
            if row[6] == "started":
                result = json.loads(payload)
                status = result.get("status")
                if status not in {"completed", "failed"}:
                    raise ValueError("journal result status must be completed or failed")
                db.execute(
                    "UPDATE qae_step_journal SET status=?,result_json=? "
                    "WHERE goal_id=? AND iteration=? AND step_id=?",
                    (status, payload, goal_id, iteration, step_id),
                )
                row = (*row[:6], status, payload)
            elif row[7] != payload:
                raise StepJournalConflictError("step result is immutable once settled")
            db.commit()
            return self._entry(row)
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

    async def load(
        self, *, goal_id: str, iteration: int, step_id: str,
    ) -> StepJournalEntry | None:
        return await asyncio.to_thread(self._load, goal_id, iteration, step_id)

    def _load(self, goal_id: str, iteration: int, step_id: str) -> StepJournalEntry | None:
        db = self._connect()
        try:
            row = db.execute(
                "SELECT goal_id,iteration,step_id,description,agent_name,"
                "idempotency_key,status,result_json FROM qae_step_journal "
                "WHERE goal_id=? AND iteration=? AND step_id=?",
                (goal_id, iteration, step_id),
            ).fetchone()
        finally:
            db.close()
        return None if row is None else self._entry(row)
