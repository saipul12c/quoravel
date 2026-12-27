"""SQLite durable task queue with fenced worker leases and bounded retries.

Delivery is at-least-once. Lease fencing prevents stale workers settling a task;
it cannot make external side effects exactly-once.
"""
from __future__ import annotations

import asyncio
import json
import math
import secrets
import sqlite3
import time
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

TaskStatus = Literal["queued", "leased", "completed", "dead_letter"]


class TaskQueueError(RuntimeError):
    """Base durable queue error."""


class TaskConflictError(TaskQueueError):
    """Task ID reused with different immutable input."""


class LeaseLostError(TaskQueueError):
    """Worker no longer owns a valid lease."""


@dataclass(frozen=True, slots=True)
class QueuedTask:
    task_id: str
    goal_id: str
    payload: Mapping[str, object]
    status: TaskStatus
    attempts: int
    max_attempts: int
    available_at: float
    worker_id: str | None = None
    lease_token: str | None = None
    lease_expires_at: float | None = None
    last_error: str | None = None
    result: Mapping[str, object] | None = None


class SQLiteTaskQueue:
    """Multi-process SQLite queue using atomic claims and expiring leases."""

    def __init__(
        self, database: str | Path, *, timeout_seconds: float = 5.0,
        retry_base_seconds: float = 1.0, retry_max_seconds: float = 300.0,
    ) -> None:
        path = str(database)
        if not path.strip() or path == ":memory:":
            raise ValueError("database must be a persistent SQLite file path")
        for name, value in (
            ("timeout_seconds", timeout_seconds),
            ("retry_base_seconds", retry_base_seconds),
            ("retry_max_seconds", retry_max_seconds),
        ):
            if isinstance(value, bool) or not isinstance(value, (int, float)):
                raise ValueError(f"{name} must be a finite positive number")
            if not math.isfinite(float(value)) or value <= 0:
                raise ValueError(f"{name} must be a finite positive number")
        if retry_max_seconds < retry_base_seconds:
            raise ValueError("retry_max_seconds must be >= retry_base_seconds")
        self.database = path
        self.timeout_seconds = float(timeout_seconds)
        self.retry_base_seconds = float(retry_base_seconds)
        self.retry_max_seconds = float(retry_max_seconds)

    def _connect(self) -> sqlite3.Connection:
        db = sqlite3.connect(self.database, timeout=self.timeout_seconds)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA busy_timeout=5000")
        db.execute("""
            CREATE TABLE IF NOT EXISTS qae_task_queue (
                task_id TEXT PRIMARY KEY, goal_id TEXT NOT NULL, payload_json TEXT NOT NULL,
                status TEXT NOT NULL CHECK(status IN
                    ('queued','leased','completed','dead_letter')),
                attempts INTEGER NOT NULL CHECK(attempts >= 0),
                max_attempts INTEGER NOT NULL CHECK(max_attempts >= 1),
                available_at REAL NOT NULL, worker_id TEXT, lease_token TEXT,
                lease_expires_at REAL, last_error TEXT, result_json TEXT,
                created_at REAL NOT NULL, updated_at REAL NOT NULL,
                CHECK ((status='leased' AND worker_id IS NOT NULL AND lease_token IS NOT NULL
                    AND lease_expires_at IS NOT NULL) OR
                    (status!='leased' AND worker_id IS NULL AND lease_token IS NULL
                    AND lease_expires_at IS NULL))
            )
        """)
        db.execute(
            "CREATE INDEX IF NOT EXISTS qae_queue_ready "
            "ON qae_task_queue(status,available_at,created_at)"
        )
        db.execute(
            "CREATE INDEX IF NOT EXISTS qae_queue_lease "
            "ON qae_task_queue(status,lease_expires_at)"
        )
        return db

    @staticmethod
    def _decode(row: sqlite3.Row | None) -> QueuedTask | None:
        if row is None:
            return None
        return QueuedTask(
            task_id=row["task_id"], goal_id=row["goal_id"],
            payload=json.loads(row["payload_json"]), status=row["status"],
            attempts=row["attempts"], max_attempts=row["max_attempts"],
            available_at=row["available_at"], worker_id=row["worker_id"],
            lease_token=row["lease_token"], lease_expires_at=row["lease_expires_at"],
            last_error=row["last_error"],
            result=None if row["result_json"] is None else json.loads(row["result_json"]),
        )

    @staticmethod
    def _now(value: float | None) -> float:
        current = time.time() if value is None else value
        if isinstance(current, bool) or not isinstance(current, (int, float)):
            raise ValueError("timestamp must be a finite number")
        if not math.isfinite(float(current)):
            raise ValueError("timestamp must be a finite number")
        return float(current)

    async def enqueue(
        self, *, task_id: str, goal_id: str, payload: Mapping[str, object],
        max_attempts: int = 3, available_at: float | None = None,
        now: float | None = None,
    ) -> QueuedTask:
        if not isinstance(task_id, str) or not task_id.strip():
            raise ValueError("task_id must be non-empty")
        if not isinstance(goal_id, str) or not goal_id.strip():
            raise ValueError("goal_id must be non-empty")
        if not isinstance(payload, Mapping):
            raise TypeError("payload must be a mapping")
        if isinstance(max_attempts, bool) or not isinstance(max_attempts, int) or max_attempts < 1:
            raise ValueError("max_attempts must be a positive integer")
        current = self._now(now)
        ready = current if available_at is None else self._now(available_at)
        encoded = json.dumps(dict(payload), ensure_ascii=False, allow_nan=False, sort_keys=True)
        return await asyncio.to_thread(
            self._enqueue, task_id, goal_id, encoded, max_attempts, ready, current
        )

    def _enqueue(self, task_id, goal_id, payload, maximum, ready, now):
        db = self._connect()
        try:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute(
                "SELECT * FROM qae_task_queue WHERE task_id=?", (task_id,)
            ).fetchone()
            if row is None:
                db.execute(
                    "INSERT INTO qae_task_queue(task_id,goal_id,payload_json,status,attempts,"
                    "max_attempts,available_at,created_at,updated_at) "
                    "VALUES(?,?,?,'queued',0,?,?,?,?)",
                    (task_id, goal_id, payload, maximum, ready, now, now),
                )
            elif (row["goal_id"], row["payload_json"], row["max_attempts"]) != (
                goal_id, payload, maximum
            ):
                raise TaskConflictError("task ID already has different immutable input")
            row = db.execute(
                "SELECT * FROM qae_task_queue WHERE task_id=?", (task_id,)
            ).fetchone()
            db.commit()
            return self._decode(row)
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

    async def claim(
        self, *, worker_id: str, lease_seconds: float = 30.0, now: float | None = None,
    ) -> QueuedTask | None:
        if not isinstance(worker_id, str) or not worker_id.strip():
            raise ValueError("worker_id must be non-empty")
        if isinstance(lease_seconds, bool) or not isinstance(lease_seconds, (int, float)):
            raise ValueError("lease_seconds must be positive")
        if not math.isfinite(float(lease_seconds)) or lease_seconds <= 0:
            raise ValueError("lease_seconds must be positive")
        current = self._now(now)
        return await asyncio.to_thread(
            self._claim, worker_id, float(lease_seconds), current
        )

    def _claim(self, worker, duration, now):
        db = self._connect()
        try:
            db.execute("BEGIN IMMEDIATE")
            expired = db.execute(
                "SELECT task_id,attempts,max_attempts FROM qae_task_queue "
                "WHERE status='leased' AND lease_expires_at<=?", (now,)
            ).fetchall()
            for row in expired:
                if row["attempts"] >= row["max_attempts"]:
                    db.execute(
                        "UPDATE qae_task_queue SET status='dead_letter',worker_id=NULL,"
                        "lease_token=NULL,lease_expires_at=NULL,"
                        "last_error=COALESCE(last_error,'worker lease expired'),updated_at=? "
                        "WHERE task_id=?", (now, row["task_id"])
                    )
                else:
                    db.execute(
                        "UPDATE qae_task_queue SET status='queued',worker_id=NULL,"
                        "lease_token=NULL,lease_expires_at=NULL,available_at=?,"
                        "last_error=COALESCE(last_error,'worker lease expired'),updated_at=? "
                        "WHERE task_id=?", (now, now, row["task_id"])
                    )
            row = db.execute(
                "SELECT * FROM qae_task_queue WHERE status='queued' AND available_at<=? "
                "ORDER BY available_at,created_at,task_id LIMIT 1", (now,)
            ).fetchone()
            if row is None:
                db.commit()
                return None
            token = secrets.token_urlsafe(24)
            db.execute(
                "UPDATE qae_task_queue SET status='leased',attempts=attempts+1,"
                "worker_id=?,lease_token=?,lease_expires_at=?,updated_at=? WHERE task_id=?",
                (worker, token, now + duration, now, row["task_id"])
            )
            row = db.execute(
                "SELECT * FROM qae_task_queue WHERE task_id=?", (row["task_id"],)
            ).fetchone()
            db.commit()
            return self._decode(row)
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

    @staticmethod
    def _owned(row, worker, token, now):
        if row is None or row["status"] != "leased":
            raise LeaseLostError("task is not leased")
        if row["worker_id"] != worker or row["lease_token"] != token:
            raise LeaseLostError("worker does not own the current lease")
        if row["lease_expires_at"] <= now:
            raise LeaseLostError("worker lease expired")
        return row

    async def heartbeat(
        self, *, task_id: str, worker_id: str, lease_token: str,
        lease_seconds: float = 30.0, now: float | None = None,
    ) -> QueuedTask:
        if isinstance(lease_seconds, bool) or not isinstance(lease_seconds, (int, float)):
            raise ValueError("lease_seconds must be positive")
        if not math.isfinite(float(lease_seconds)) or lease_seconds <= 0:
            raise ValueError("lease_seconds must be positive")
        current = self._now(now)
        return await asyncio.to_thread(
            self._heartbeat, task_id, worker_id, lease_token, float(lease_seconds), current
        )

    def _heartbeat(self, task_id, worker, token, duration, now):
        db = self._connect()
        try:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute(
                "SELECT * FROM qae_task_queue WHERE task_id=?", (task_id,)
            ).fetchone()
            self._owned(row, worker, token, now)
            db.execute(
                "UPDATE qae_task_queue SET lease_expires_at=?,updated_at=? WHERE task_id=?",
                (now + duration, now, task_id)
            )
            row = db.execute(
                "SELECT * FROM qae_task_queue WHERE task_id=?", (task_id,)
            ).fetchone()
            db.commit()
            return self._decode(row)
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

    async def complete(
        self, *, task_id: str, worker_id: str, lease_token: str,
        result: Mapping[str, object], now: float | None = None,
    ) -> QueuedTask:
        if not isinstance(result, Mapping):
            raise TypeError("result must be a mapping")
        encoded = json.dumps(dict(result), ensure_ascii=False, allow_nan=False, sort_keys=True)
        return await asyncio.to_thread(
            self._complete, task_id, worker_id, lease_token, encoded, self._now(now)
        )

    def _complete(self, task_id, worker, token, result, now):
        db = self._connect()
        try:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute(
                "SELECT * FROM qae_task_queue WHERE task_id=?", (task_id,)
            ).fetchone()
            self._owned(row, worker, token, now)
            db.execute(
                "UPDATE qae_task_queue SET status='completed',worker_id=NULL,lease_token=NULL,"
                "lease_expires_at=NULL,result_json=?,last_error=NULL,updated_at=? WHERE task_id=?",
                (result, now, task_id)
            )
            row = db.execute(
                "SELECT * FROM qae_task_queue WHERE task_id=?", (task_id,)
            ).fetchone()
            db.commit()
            return self._decode(row)
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

    async def fail(
        self, *, task_id: str, worker_id: str, lease_token: str,
        error: str, retry: bool = True, now: float | None = None,
    ) -> QueuedTask:
        if not isinstance(error, str) or not error.strip():
            raise ValueError("error must be non-empty")
        if not isinstance(retry, bool):
            raise TypeError("retry must be boolean")
        return await asyncio.to_thread(
            self._fail, task_id, worker_id, lease_token, error, retry, self._now(now)
        )

    def _fail(self, task_id, worker, token, error, retry, now):
        db = self._connect()
        try:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute(
                "SELECT * FROM qae_task_queue WHERE task_id=?", (task_id,)
            ).fetchone()
            self._owned(row, worker, token, now)
            dead = not retry or row["attempts"] >= row["max_attempts"]
            delay = min(
                self.retry_base_seconds * 2 ** max(0, row["attempts"] - 1),
                self.retry_max_seconds
            )
            db.execute(
                "UPDATE qae_task_queue SET status=?,worker_id=NULL,lease_token=NULL,"
                "lease_expires_at=NULL,available_at=?,last_error=?,updated_at=? WHERE task_id=?",
                ("dead_letter" if dead else "queued", now if dead else now + delay,
                 error[:4000], now, task_id)
            )
            row = db.execute(
                "SELECT * FROM qae_task_queue WHERE task_id=?", (task_id,)
            ).fetchone()
            db.commit()
            return self._decode(row)
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

    async def get(self, task_id: str) -> QueuedTask | None:
        return await asyncio.to_thread(self._get, task_id)

    def _get(self, task_id):
        db = self._connect()
        try:
            return self._decode(db.execute(
                "SELECT * FROM qae_task_queue WHERE task_id=?", (task_id,)
            ).fetchone())
        finally:
            db.close()

    async def dead_letters(self, *, limit: int = 100) -> tuple[QueuedTask, ...]:
        if isinstance(limit, bool) or not isinstance(limit, int) or not 1 <= limit <= 1000:
            raise ValueError("limit must be from 1 to 1000")
        return await asyncio.to_thread(self._dead_letters, limit)

    def _dead_letters(self, limit):
        db = self._connect()
        try:
            rows = db.execute(
                "SELECT * FROM qae_task_queue WHERE status='dead_letter' "
                "ORDER BY updated_at,task_id LIMIT ?", (limit,)
            ).fetchall()
            return tuple(self._decode(row) for row in rows)
        finally:
            db.close()

    async def requeue_dead_letter(
        self, *, task_id: str, now: float | None = None,
    ) -> QueuedTask:
        return await asyncio.to_thread(self._requeue, task_id, self._now(now))

    def _requeue(self, task_id, now):
        db = self._connect()
        try:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute(
                "SELECT * FROM qae_task_queue WHERE task_id=?", (task_id,)
            ).fetchone()
            if row is None or row["status"] != "dead_letter":
                raise TaskQueueError("only dead-letter tasks can be requeued")
            db.execute(
                "UPDATE qae_task_queue SET status='queued',attempts=0,available_at=?,"
                "last_error=NULL,updated_at=? WHERE task_id=?", (now, now, task_id)
            )
            row = db.execute(
                "SELECT * FROM qae_task_queue WHERE task_id=?", (task_id,)
            ).fetchone()
            db.commit()
            return self._decode(row)
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()
