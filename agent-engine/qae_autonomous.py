"""Bounded, provider-agnostic autonomous goal execution for QAE.

The loop plans and evaluates structured subtasks, then delegates execution to an
injected executor. It never runs model-generated shell commands or code.
"""
from __future__ import annotations

import asyncio
import hashlib
import inspect
import json
import math
import sqlite3
from collections.abc import Awaitable, Callable, Mapping, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, ClassVar, Literal, Protocol

from qae import AgentOrchestrator, AgentResult, AgentTask, ModelProvider
from qae_step_journal import (
    SQLiteStepExecutionJournal,
    StepJournalConflictError,
    UnresolvedStepIntentError,
)

RunStatus = Literal[
    "completed", "incomplete", "budget_exhausted", "cancelled",
    "approval_denied", "failed",
]
StepStatus = Literal["completed", "failed", "skipped"]


class AutonomousError(RuntimeError):
    """Base error for autonomous execution failures."""


class PlanValidationError(AutonomousError):
    """Raised when a generated plan is malformed or unsafe."""


class _RunCancelled(Exception):
    pass


class _DeadlineExceeded(TimeoutError):
    pass


@dataclass(frozen=True, slots=True)
class GoalSpec:
    id: str
    description: str
    success_criteria: tuple[str, ...]
    constraints: tuple[str, ...] = ()
    context: dict[str, Any] = field(default_factory=dict)
    max_iterations: int = 3
    max_steps: int = 12
    timeout_seconds: float = 300.0

    def __post_init__(self) -> None:
        if not isinstance(self.id, str) or not self.id.strip():
            raise ValueError("goal id must be a non-empty string")
        if not isinstance(self.description, str) or not self.description.strip():
            raise ValueError("goal description must be a non-empty string")
        if not isinstance(self.success_criteria, (tuple, list)) or not self.success_criteria:
            raise ValueError("success_criteria must contain at least one item")
        if any(not isinstance(item, str) or not item.strip() for item in self.success_criteria):
            raise ValueError("success_criteria items must be non-empty strings")
        if not isinstance(self.constraints, (tuple, list)) or any(
            not isinstance(item, str) or not item.strip() for item in self.constraints
        ):
            raise ValueError("constraints must contain non-empty strings")
        if not isinstance(self.context, dict):
            raise TypeError("goal context must be a dictionary")
        if (
            isinstance(self.max_iterations, bool)
            or not isinstance(self.max_iterations, int)
            or self.max_iterations < 1
        ):
            raise ValueError("max_iterations must be a positive integer")
        if (
            isinstance(self.max_steps, bool)
            or not isinstance(self.max_steps, int)
            or self.max_steps < 1
        ):
            raise ValueError("max_steps must be a positive integer")
        if isinstance(self.timeout_seconds, bool) or not isinstance(
            self.timeout_seconds, (int, float)
        ):
            raise ValueError("timeout_seconds must be a finite positive number")
        if not math.isfinite(float(self.timeout_seconds)) or self.timeout_seconds <= 0:
            raise ValueError("timeout_seconds must be a finite positive number")
        object.__setattr__(self, "success_criteria", tuple(self.success_criteria))
        object.__setattr__(self, "constraints", tuple(self.constraints))
        object.__setattr__(self, "context", dict(self.context))


@dataclass(frozen=True, slots=True)
class PlanStep:
    id: str
    description: str
    assigned_to: str
    depends_on: tuple[str, ...] = ()

    def __post_init__(self) -> None:
        for label, value in (
            ("step id", self.id),
            ("step description", self.description),
            ("assigned_to", self.assigned_to),
        ):
            if not isinstance(value, str) or not value.strip():
                raise PlanValidationError(f"{label} must be a non-empty string")
        if not isinstance(self.depends_on, (tuple, list)):
            raise PlanValidationError("depends_on must be a list or tuple")
        dependencies = tuple(self.depends_on)
        if any(not isinstance(item, str) or not item.strip() for item in dependencies):
            raise PlanValidationError("dependency IDs must be non-empty strings")
        if len(set(dependencies)) != len(dependencies):
            raise PlanValidationError(f"step {self.id!r} has duplicate dependencies")
        if self.id in dependencies:
            raise PlanValidationError(f"step {self.id!r} cannot depend on itself")
        object.__setattr__(self, "depends_on", dependencies)


@dataclass(frozen=True, slots=True)
class ExecutionPlan:
    goal_id: str
    steps: tuple[PlanStep, ...]

    def __post_init__(self) -> None:
        if not isinstance(self.goal_id, str) or not self.goal_id.strip():
            raise PlanValidationError("plan goal_id must be a non-empty string")
        if not isinstance(self.steps, (tuple, list)):
            raise PlanValidationError("plan steps must be a list or tuple")
        steps = tuple(self.steps)
        if any(not isinstance(step, PlanStep) for step in steps):
            raise PlanValidationError("every plan step must be a PlanStep")
        object.__setattr__(self, "steps", steps)
        self.topological_steps()

    def topological_steps(self) -> tuple[PlanStep, ...]:
        """Return stable dependency order; reject missing edges and cycles."""
        by_id: dict[str, PlanStep] = {}
        for step in self.steps:
            if step.id in by_id:
                raise PlanValidationError(f"duplicate step ID: {step.id}")
            by_id[step.id] = step
        for step in self.steps:
            missing = [dep for dep in step.depends_on if dep not in by_id]
            if missing:
                raise PlanValidationError(
                    f"step {step.id!r} depends on unknown step(s): {', '.join(missing)}"
                )
        indegree = {step.id: len(step.depends_on) for step in self.steps}
        ready = [step.id for step in self.steps if indegree[step.id] == 0]
        ordered: list[PlanStep] = []
        while ready:
            current = ready.pop(0)
            ordered.append(by_id[current])
            for candidate in self.steps:
                if current in candidate.depends_on:
                    indegree[candidate.id] -= 1
                    if indegree[candidate.id] == 0:
                        ready.append(candidate.id)
        if len(ordered) != len(self.steps):
            raise PlanValidationError("execution plan contains a dependency cycle")
        return tuple(ordered)


@dataclass(frozen=True, slots=True)
class GoalEvaluation:
    completed: bool
    reason: str
    feedback: str = ""

    def __post_init__(self) -> None:
        if not isinstance(self.completed, bool):
            raise TypeError("evaluation completed must be a boolean")
        if not isinstance(self.reason, str) or not isinstance(self.feedback, str):
            raise TypeError("evaluation reason and feedback must be strings")


@dataclass(frozen=True, slots=True)
class StepExecutionResult:
    iteration: int
    step_id: str
    agent_name: str
    status: StepStatus
    content: str = ""
    error: str | None = None

    @property
    def success(self) -> bool:
        return self.status == "completed"


@dataclass(frozen=True, slots=True)
class AutonomousEvent:
    event_type: str
    goal_id: str
    iteration: int
    step_id: str | None = None
    detail: Mapping[str, Any] = field(default_factory=dict)


@dataclass(frozen=True, slots=True)
class AutonomousRunResult:
    goal_id: str
    status: RunStatus
    iterations: int
    steps_executed: int
    plan: ExecutionPlan | None
    step_results: tuple[StepExecutionResult, ...]
    evaluation: GoalEvaluation | None = None
    error: str | None = None
    checkpoint_revision: int | None = None


@dataclass(frozen=True, slots=True)
class AutonomousCheckpoint:
    """Versioned JSON snapshot captured after a fully settled iteration boundary."""

    goal_id: str
    iteration: int
    steps_executed: int
    observations: tuple[Mapping[str, Any], ...] = ()
    plan: ExecutionPlan | None = None
    step_results: tuple[StepExecutionResult, ...] = ()
    evaluation: GoalEvaluation | None = None
    repeated_failure_signature: tuple[tuple[str, str], ...] = ()
    repeated_failure_count: int = 0

    SCHEMA_VERSION: ClassVar[int] = 1

    def __post_init__(self) -> None:
        if not isinstance(self.goal_id, str) or not self.goal_id.strip():
            raise ValueError("checkpoint goal_id must be a non-empty string")
        for name, value, minimum in (
            ("iteration", self.iteration, 1),
            ("steps_executed", self.steps_executed, 0),
            ("repeated_failure_count", self.repeated_failure_count, 0),
        ):
            if isinstance(value, bool) or not isinstance(value, int) or value < minimum:
                raise ValueError(f"checkpoint {name} must be an integer >= {minimum}")
        if not isinstance(self.observations, (tuple, list)) or any(
            not isinstance(item, Mapping) for item in self.observations
        ):
            raise ValueError("checkpoint observations must be mappings")
        if self.plan is not None and (
            not isinstance(self.plan, ExecutionPlan) or self.plan.goal_id != self.goal_id
        ):
            raise ValueError("checkpoint plan must belong to the checkpoint goal")
        if not isinstance(self.step_results, (tuple, list)) or any(
            not isinstance(item, StepExecutionResult) for item in self.step_results
        ):
            raise ValueError("checkpoint step_results must contain StepExecutionResult values")
        if self.evaluation is not None and not isinstance(self.evaluation, GoalEvaluation):
            raise ValueError("checkpoint evaluation must be a GoalEvaluation or None")
        if not isinstance(self.repeated_failure_signature, (tuple, list)):
            raise ValueError("checkpoint failure signature must be a sequence")
        signature = tuple(self.repeated_failure_signature)
        if any(
            not isinstance(pair, (tuple, list)) or len(pair) != 2
            or any(not isinstance(value, str) for value in pair)
            for pair in signature
        ):
            raise ValueError("checkpoint failure signature entries must be string pairs")
        if self.repeated_failure_count == 0 and signature:
            raise ValueError("checkpoint failure signature requires a positive count")
        if self.repeated_failure_count > 0 and not signature:
            raise ValueError("checkpoint positive failure count requires a failure signature")
        object.__setattr__(self, "observations", tuple(dict(item) for item in self.observations))
        object.__setattr__(self, "step_results", tuple(self.step_results))
        object.__setattr__(self, "repeated_failure_signature", signature)

    def to_json(self) -> str:
        """Serialize a deterministic, versioned snapshot as JSON."""
        payload = {
            "schema_version": self.SCHEMA_VERSION,
            "goal_id": self.goal_id,
            "iteration": self.iteration,
            "steps_executed": self.steps_executed,
            "observations": [dict(item) for item in self.observations],
            "plan": None if self.plan is None else {
                "goal_id": self.plan.goal_id,
                "steps": [{
                    "id": step.id, "description": step.description,
                    "assigned_to": step.assigned_to,
                    "depends_on": list(step.depends_on),
                } for step in self.plan.steps],
            },
            "step_results": [{
                "iteration": item.iteration, "step_id": item.step_id,
                "agent_name": item.agent_name, "status": item.status,
                "content": item.content, "error": item.error,
            } for item in self.step_results],
            "evaluation": None if self.evaluation is None else {
                "completed": self.evaluation.completed,
                "reason": self.evaluation.reason,
                "feedback": self.evaluation.feedback,
            },
            "repeated_failure_signature": [list(pair) for pair in self.repeated_failure_signature],
            "repeated_failure_count": self.repeated_failure_count,
        }
        try:
            return json.dumps(payload, ensure_ascii=False, allow_nan=False, sort_keys=True)
        except (TypeError, ValueError) as error:
            raise PlanValidationError("checkpoint contains non-JSON-safe values") from error

    @classmethod
    def from_json(cls, content: str) -> AutonomousCheckpoint:
        """Load only the current, explicitly versioned checkpoint schema."""
        payload = _parse_object(content, "checkpoint")
        expected = {
            "schema_version", "goal_id", "iteration", "steps_executed",
            "observations", "plan", "step_results", "evaluation",
            "repeated_failure_signature", "repeated_failure_count",
        }
        _exact_keys(payload, expected, "checkpoint")
        version = payload["schema_version"]
        if (
            isinstance(version, bool)
            or not isinstance(version, int)
            or version != cls.SCHEMA_VERSION
        ):
            raise PlanValidationError(f"unsupported checkpoint schema version: {version!r}")

        def integer(value: Any, label: str, minimum: int) -> int:
            if isinstance(value, bool) or not isinstance(value, int) or value < minimum:
                raise PlanValidationError(f"checkpoint {label} must be an integer >= {minimum}")
            return value

        observations = payload["observations"]
        if not isinstance(observations, list) or any(not isinstance(x, dict) for x in observations):
            raise PlanValidationError("checkpoint observations must be a list of objects")

        raw_plan = payload["plan"]
        plan_value = None
        if raw_plan is not None:
            if not isinstance(raw_plan, dict):
                raise PlanValidationError("checkpoint plan must be an object or null")
            _exact_keys(raw_plan, {"goal_id", "steps"}, "checkpoint plan")
            raw_steps = raw_plan["steps"]
            if not isinstance(raw_steps, list):
                raise PlanValidationError("checkpoint plan steps must be a list")
            parsed_steps = []
            for raw_step in raw_steps:
                if not isinstance(raw_step, dict):
                    raise PlanValidationError("checkpoint plan step must be an object")
                _exact_keys(
                    raw_step,
                    {"id", "description", "assigned_to", "depends_on"},
                    "checkpoint plan step",
                )
                if not isinstance(raw_step["depends_on"], list):
                    raise PlanValidationError("checkpoint dependencies must be a list")
                parsed_steps.append(PlanStep(
                    raw_step["id"], raw_step["description"], raw_step["assigned_to"],
                    tuple(raw_step["depends_on"]),
                ))
            plan_value = ExecutionPlan(raw_plan["goal_id"], tuple(parsed_steps))

        raw_results = payload["step_results"]
        if not isinstance(raw_results, list):
            raise PlanValidationError("checkpoint step_results must be a list")
        parsed_results = []
        for raw_result in raw_results:
            if not isinstance(raw_result, dict):
                raise PlanValidationError("checkpoint step result must be an object")
            _exact_keys(
                raw_result,
                {"iteration", "step_id", "agent_name", "status", "content", "error"},
                "checkpoint step result",
            )
            if raw_result["status"] not in {"completed", "failed", "skipped"}:
                raise PlanValidationError("checkpoint step result has an invalid status")
            if raw_result["error"] is not None and not isinstance(raw_result["error"], str):
                raise PlanValidationError("checkpoint step result error must be a string or null")
            if any(
                not isinstance(raw_result[key], str)
                for key in ("step_id", "agent_name", "content")
            ):
                raise PlanValidationError("checkpoint step result text fields must be strings")
            parsed_results.append(StepExecutionResult(
                integer(raw_result["iteration"], "result iteration", 1),
                raw_result["step_id"], raw_result["agent_name"], raw_result["status"],
                raw_result["content"], raw_result["error"],
            ))

        raw_evaluation = payload["evaluation"]
        evaluation_value = None
        if raw_evaluation is not None:
            if not isinstance(raw_evaluation, dict):
                raise PlanValidationError("checkpoint evaluation must be an object or null")
            _exact_keys(
                raw_evaluation,
                {"completed", "reason", "feedback"},
                "checkpoint evaluation",
            )
            if not isinstance(raw_evaluation["completed"], bool) or any(
                not isinstance(raw_evaluation[key], str) for key in ("reason", "feedback")
            ):
                raise PlanValidationError("checkpoint evaluation fields have invalid types")
            evaluation_value = GoalEvaluation(
                raw_evaluation["completed"], raw_evaluation["reason"], raw_evaluation["feedback"]
            )

        raw_signature = payload["repeated_failure_signature"]
        if not isinstance(raw_signature, list):
            raise PlanValidationError("checkpoint failure signature must be a list")
        if any(not isinstance(pair, list) or len(pair) != 2
               or any(not isinstance(value, str) for value in pair) for pair in raw_signature):
            raise PlanValidationError("checkpoint failure signature entries must be string pairs")

        try:
            return cls(
                goal_id=payload["goal_id"],
                iteration=integer(payload["iteration"], "iteration", 1),
                steps_executed=integer(payload["steps_executed"], "steps_executed", 0),
                observations=tuple(observations),
                plan=plan_value,
                step_results=tuple(parsed_results),
                evaluation=evaluation_value,
                repeated_failure_signature=tuple(tuple(pair) for pair in raw_signature),
                repeated_failure_count=integer(
                    payload["repeated_failure_count"], "repeated_failure_count", 0
                ),
            )
        except (TypeError, ValueError) as error:
            raise PlanValidationError(f"invalid checkpoint state: {error}") from error




@dataclass(frozen=True, slots=True)
class AutonomousRunEnvelope:
    """Versioned run metadata captured at a settled iteration boundary."""

    goal: GoalSpec
    checkpoint: AutonomousCheckpoint
    remaining_timeout_seconds: float
    status: Literal[
        "ready", "completed", "incomplete", "failed", "cancelled", "approval_denied"
    ] = "ready"

    SCHEMA_VERSION: ClassVar[int] = 1

    def __post_init__(self) -> None:
        if not isinstance(self.goal, GoalSpec):
            raise TypeError("envelope goal must be a GoalSpec")
        if not isinstance(self.checkpoint, AutonomousCheckpoint):
            raise TypeError("envelope checkpoint must be an AutonomousCheckpoint")
        if self.checkpoint.goal_id != self.goal.id:
            raise ValueError("envelope checkpoint must belong to its goal")
        if (
            isinstance(self.remaining_timeout_seconds, bool)
            or not isinstance(self.remaining_timeout_seconds, (int, float))
            or not math.isfinite(float(self.remaining_timeout_seconds))
            or self.remaining_timeout_seconds <= 0
            or self.remaining_timeout_seconds > self.goal.timeout_seconds
        ):
            raise ValueError("remaining timeout must be finite, positive, and within goal budget")
        if self.status not in {
            "ready", "completed", "incomplete", "failed", "cancelled", "approval_denied"
        }:
            raise ValueError("envelope status is invalid")
        if self.status == "ready" and self.checkpoint.evaluation is not None:
            if self.checkpoint.evaluation.completed:
                raise ValueError("ready envelope cannot contain a completed evaluation")

    def to_json(self) -> str:
        goal_payload = {
            "id": self.goal.id, "description": self.goal.description,
            "success_criteria": list(self.goal.success_criteria),
            "constraints": list(self.goal.constraints), "context": self.goal.context,
            "max_iterations": self.goal.max_iterations, "max_steps": self.goal.max_steps,
            "timeout_seconds": self.goal.timeout_seconds,
        }
        payload = {
            "schema_version": self.SCHEMA_VERSION, "goal": goal_payload,
            "checkpoint": json.loads(self.checkpoint.to_json()),
            "remaining_timeout_seconds": self.remaining_timeout_seconds,
            "status": self.status,
        }
        try:
            return json.dumps(payload, ensure_ascii=False, allow_nan=False, sort_keys=True)
        except (TypeError, ValueError) as error:
            raise PlanValidationError("run envelope contains non-JSON-safe values") from error

    @classmethod
    def from_json(cls, content: str) -> AutonomousRunEnvelope:
        payload = _parse_object(content, "run envelope")
        _exact_keys(
            payload,
            {"schema_version", "goal", "checkpoint", "remaining_timeout_seconds", "status"},
            "run envelope",
        )
        version = payload["schema_version"]
        if (
            isinstance(version, bool)
            or not isinstance(version, int)
            or version != cls.SCHEMA_VERSION
        ):
            raise PlanValidationError(f"unsupported run envelope schema version: {version!r}")
        raw_goal = payload["goal"]
        if not isinstance(raw_goal, dict):
            raise PlanValidationError("run envelope goal must be an object")
        _exact_keys(
            raw_goal,
            {"id", "description", "success_criteria", "constraints", "context",
             "max_iterations", "max_steps", "timeout_seconds"},
            "run envelope goal",
        )
        if not isinstance(raw_goal["success_criteria"], list):
            raise PlanValidationError("run envelope success_criteria must be an array")
        if not isinstance(raw_goal["constraints"], list):
            raise PlanValidationError("run envelope constraints must be an array")
        if not isinstance(raw_goal["context"], dict):
            raise PlanValidationError("run envelope context must be an object")
        if not isinstance(payload["status"], str):
            raise PlanValidationError("run envelope status must be a string")
        try:
            goal_value = GoalSpec(
                id=raw_goal["id"], description=raw_goal["description"],
                success_criteria=tuple(raw_goal["success_criteria"]),
                constraints=tuple(raw_goal["constraints"]), context=raw_goal["context"],
                max_iterations=raw_goal["max_iterations"], max_steps=raw_goal["max_steps"],
                timeout_seconds=raw_goal["timeout_seconds"],
            )
            checkpoint_value = AutonomousCheckpoint.from_json(json.dumps(
                payload["checkpoint"], ensure_ascii=False, allow_nan=False
            ))
            return cls(
                goal_value, checkpoint_value, payload["remaining_timeout_seconds"],
                payload["status"],
            )
        except (TypeError, ValueError) as error:
            raise PlanValidationError(f"invalid run envelope state: {error}") from error




@dataclass(frozen=True, slots=True)
class StoredAutonomousCheckpoint:
    """A checkpoint and its monotonically increasing storage revision."""

    checkpoint: AutonomousCheckpoint
    revision: int


class CheckpointConflictError(AutonomousError):
    """Raised when a checkpoint write uses a stale storage revision."""


class CheckpointStore(Protocol):
    """Replaceable persistence contract for autonomous checkpoints."""

    async def save(
        self, checkpoint: AutonomousCheckpoint, *, expected_revision: int = 0
    ) -> int: ...

    async def load(self, goal_id: str) -> StoredAutonomousCheckpoint | None: ...

    async def delete(self, goal_id: str, *, expected_revision: int) -> bool: ...


class SQLiteCheckpointStore:
    """SQLite-backed checkpoint persistence using only the Python standard library.

    One row is stored per goal ID. Writes use optimistic revision checks so two
    workers cannot silently overwrite a newer checkpoint. This is a checkpoint
    store, not a queue, worker lease, or exactly-once side-effect mechanism.
    """

    def __init__(
        self, database: str | Path, *, timeout_seconds: float = 5.0
    ) -> None:
        database_path = str(database)
        if not database_path.strip() or database_path == ":memory:":
            raise ValueError("database must be a persistent SQLite file path")
        if (
            isinstance(timeout_seconds, bool)
            or not isinstance(timeout_seconds, (int, float))
            or not math.isfinite(float(timeout_seconds))
            or timeout_seconds <= 0
        ):
            raise ValueError("timeout_seconds must be a finite positive number")
        self.database = database_path
        self.timeout_seconds = float(timeout_seconds)

    @staticmethod
    def _validate_revision(revision: int) -> None:
        if isinstance(revision, bool) or not isinstance(revision, int) or revision < 0:
            raise ValueError("expected_revision must be a non-negative integer")

    @staticmethod
    def _validate_goal_id(goal_id: str) -> None:
        if not isinstance(goal_id, str) or not goal_id.strip():
            raise ValueError("goal_id must be a non-empty string")

    def _connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(
            self.database, timeout=self.timeout_seconds
        )
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS qae_autonomous_checkpoints (
                goal_id TEXT PRIMARY KEY,
                revision INTEGER NOT NULL CHECK (revision >= 1),
                payload TEXT NOT NULL
            )
            """
        )
        return connection

    async def save(
        self, checkpoint: AutonomousCheckpoint, *, expected_revision: int = 0
    ) -> int:
        if not isinstance(checkpoint, AutonomousCheckpoint):
            raise TypeError("checkpoint must be an AutonomousCheckpoint")
        self._validate_revision(expected_revision)
        payload = checkpoint.to_json()
        return await asyncio.to_thread(
            self._save_sync, checkpoint.goal_id, payload, expected_revision
        )

    def _save_sync(
        self, goal_id: str, payload: str, expected_revision: int
    ) -> int:
        connection = self._connect()
        try:
            connection.execute("BEGIN IMMEDIATE")
            row = connection.execute(
                "SELECT revision FROM qae_autonomous_checkpoints WHERE goal_id = ?",
                (goal_id,),
            ).fetchone()
            current_revision = 0 if row is None else int(row[0])
            if current_revision != expected_revision:
                raise CheckpointConflictError(
                    f"checkpoint revision conflict for {goal_id!r}: "
                    f"expected {expected_revision}, found {current_revision}"
                )
            next_revision = current_revision + 1
            if row is None:
                connection.execute(
                    "INSERT INTO qae_autonomous_checkpoints "
                    "(goal_id, revision, payload) VALUES (?, ?, ?)",
                    (goal_id, next_revision, payload),
                )
            else:
                connection.execute(
                    "UPDATE qae_autonomous_checkpoints "
                    "SET revision = ?, payload = ? WHERE goal_id = ?",
                    (next_revision, payload, goal_id),
                )
            connection.commit()
            return next_revision
        except Exception:
            connection.rollback()
            raise
        finally:
            connection.close()

    async def load(self, goal_id: str) -> StoredAutonomousCheckpoint | None:
        self._validate_goal_id(goal_id)
        return await asyncio.to_thread(self._load_sync, goal_id)

    def _load_sync(self, goal_id: str) -> StoredAutonomousCheckpoint | None:
        connection = self._connect()
        try:
            row = connection.execute(
                "SELECT revision, payload FROM qae_autonomous_checkpoints "
                "WHERE goal_id = ?",
                (goal_id,),
            ).fetchone()
        finally:
            connection.close()
        if row is None:
            return None
        checkpoint = AutonomousCheckpoint.from_json(row[1])
        if checkpoint.goal_id != goal_id:
            raise PlanValidationError(
                "stored checkpoint goal_id does not match its storage key"
            )
        return StoredAutonomousCheckpoint(checkpoint, int(row[0]))

    async def delete(self, goal_id: str, *, expected_revision: int) -> bool:
        self._validate_goal_id(goal_id)
        self._validate_revision(expected_revision)
        return await asyncio.to_thread(
            self._delete_sync, goal_id, expected_revision
        )

    def _delete_sync(self, goal_id: str, expected_revision: int) -> bool:
        connection = self._connect()
        try:
            connection.execute("BEGIN IMMEDIATE")
            row = connection.execute(
                "SELECT revision FROM qae_autonomous_checkpoints WHERE goal_id = ?",
                (goal_id,),
            ).fetchone()
            if row is None:
                connection.commit()
                return False
            current_revision = int(row[0])
            if current_revision != expected_revision:
                raise CheckpointConflictError(
                    f"checkpoint revision conflict for {goal_id!r}: "
                    f"expected {expected_revision}, found {current_revision}"
                )
            connection.execute(
                "DELETE FROM qae_autonomous_checkpoints WHERE goal_id = ?",
                (goal_id,),
            )
            connection.commit()
            return True
        except Exception:
            connection.rollback()
            raise
        finally:
            connection.close()


@dataclass(frozen=True, slots=True)
class StoredAutonomousRunEnvelope:
    """A persisted run envelope and its monotonically increasing revision."""

    envelope: AutonomousRunEnvelope
    revision: int


class RunEnvelopeStore(Protocol):
    """Replaceable persistence contract for complete autonomous run envelopes."""

    async def save(
        self, envelope: AutonomousRunEnvelope, *, expected_revision: int = 0
    ) -> int: ...

    async def load(self, goal_id: str) -> StoredAutonomousRunEnvelope | None: ...

    async def delete(self, goal_id: str, *, expected_revision: int) -> bool: ...


class SQLiteRunEnvelopeStore:
    """SQLite persistence for versioned run envelopes, separate from checkpoints."""

    def __init__(
        self, database: str | Path, *, timeout_seconds: float = 5.0
    ) -> None:
        database_path = str(database)
        if not database_path.strip() or database_path == ":memory:":
            raise ValueError("database must be a persistent SQLite file path")
        if (
            isinstance(timeout_seconds, bool)
            or not isinstance(timeout_seconds, (int, float))
            or not math.isfinite(float(timeout_seconds))
            or timeout_seconds <= 0
        ):
            raise ValueError("timeout_seconds must be a finite positive number")
        self.database = database_path
        self.timeout_seconds = float(timeout_seconds)

    @staticmethod
    def _validate_revision(revision: int) -> None:
        SQLiteCheckpointStore._validate_revision(revision)

    @staticmethod
    def _validate_goal_id(goal_id: str) -> None:
        SQLiteCheckpointStore._validate_goal_id(goal_id)

    def _connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(
            self.database, timeout=self.timeout_seconds
        )
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS qae_autonomous_run_envelopes (
                goal_id TEXT PRIMARY KEY,
                revision INTEGER NOT NULL CHECK (revision >= 1),
                payload TEXT NOT NULL
            )
            """
        )
        return connection

    async def save(
        self, envelope: AutonomousRunEnvelope, *, expected_revision: int = 0
    ) -> int:
        if not isinstance(envelope, AutonomousRunEnvelope):
            raise TypeError("envelope must be an AutonomousRunEnvelope")
        self._validate_revision(expected_revision)
        payload = envelope.to_json()
        return await asyncio.to_thread(
            self._save_sync, envelope.goal.id, payload, expected_revision
        )

    def _save_sync(
        self, goal_id: str, payload: str, expected_revision: int
    ) -> int:
        connection = self._connect()
        try:
            connection.execute("BEGIN IMMEDIATE")
            row = connection.execute(
                "SELECT revision FROM qae_autonomous_run_envelopes "
                "WHERE goal_id = ?",
                (goal_id,),
            ).fetchone()
            current_revision = 0 if row is None else int(row[0])
            if current_revision != expected_revision:
                raise CheckpointConflictError(
                    f"run envelope revision conflict for {goal_id!r}: "
                    f"expected {expected_revision}, found {current_revision}"
                )
            next_revision = current_revision + 1
            if row is None:
                connection.execute(
                    "INSERT INTO qae_autonomous_run_envelopes "
                    "(goal_id, revision, payload) VALUES (?, ?, ?)",
                    (goal_id, next_revision, payload),
                )
            else:
                connection.execute(
                    "UPDATE qae_autonomous_run_envelopes "
                    "SET revision = ?, payload = ? WHERE goal_id = ?",
                    (next_revision, payload, goal_id),
                )
            connection.commit()
            return next_revision
        except Exception:
            connection.rollback()
            raise
        finally:
            connection.close()

    async def load(self, goal_id: str) -> StoredAutonomousRunEnvelope | None:
        self._validate_goal_id(goal_id)
        return await asyncio.to_thread(self._load_sync, goal_id)

    def _load_sync(self, goal_id: str) -> StoredAutonomousRunEnvelope | None:
        connection = self._connect()
        try:
            row = connection.execute(
                "SELECT revision, payload FROM qae_autonomous_run_envelopes "
                "WHERE goal_id = ?",
                (goal_id,),
            ).fetchone()
        finally:
            connection.close()
        if row is None:
            return None
        envelope = AutonomousRunEnvelope.from_json(row[1])
        if envelope.goal.id != goal_id:
            raise PlanValidationError(
                "stored run envelope goal_id does not match its storage key"
            )
        return StoredAutonomousRunEnvelope(envelope, int(row[0]))

    async def delete(self, goal_id: str, *, expected_revision: int) -> bool:
        self._validate_goal_id(goal_id)
        self._validate_revision(expected_revision)
        return await asyncio.to_thread(
            self._delete_sync, goal_id, expected_revision
        )

    def _delete_sync(self, goal_id: str, expected_revision: int) -> bool:
        connection = self._connect()
        try:
            connection.execute("BEGIN IMMEDIATE")
            row = connection.execute(
                "SELECT revision FROM qae_autonomous_run_envelopes "
                "WHERE goal_id = ?",
                (goal_id,),
            ).fetchone()
            if row is None:
                connection.commit()
                return False
            current_revision = int(row[0])
            if current_revision != expected_revision:
                raise CheckpointConflictError(
                    f"run envelope revision conflict for {goal_id!r}: "
                    f"expected {expected_revision}, found {current_revision}"
                )
            connection.execute(
                "DELETE FROM qae_autonomous_run_envelopes WHERE goal_id = ?",
                (goal_id,),
            )
            connection.commit()
            return True
        except Exception:
            connection.rollback()
            raise
        finally:
            connection.close()


class PlanGenerator(Protocol):
    async def create_plan(
        self, goal: GoalSpec, observations: Sequence[Mapping[str, Any]]
    ) -> ExecutionPlan: ...


class GoalEvaluator(Protocol):
    async def evaluate(
        self, goal: GoalSpec, plan: ExecutionPlan,
        step_results: Sequence[StepExecutionResult],
    ) -> GoalEvaluation: ...


class StepExecutor(Protocol):
    async def execute(
        self, goal: GoalSpec, step: PlanStep, *, iteration: int,
        previous_results: Sequence[StepExecutionResult],
    ) -> AgentResult: ...


ApprovalHandler = Callable[
    [GoalSpec, PlanStep, int], bool | Awaitable[bool]
]
EventSink = Callable[[AutonomousEvent], None]


def _reject_duplicate_keys(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"duplicate JSON key: {key}")
        result[key] = value
    return result


def _parse_object(content: str, label: str) -> dict[str, Any]:
    try:
        value = json.loads(content, object_pairs_hook=_reject_duplicate_keys)
    except (TypeError, json.JSONDecodeError, ValueError) as error:
        raise PlanValidationError(f"{label} response must be unambiguous JSON") from error
    if not isinstance(value, dict):
        raise PlanValidationError(f"{label} response must be a JSON object")
    return value


def _exact_keys(value: dict[str, Any], expected: set[str], label: str) -> None:
    if set(value) != expected:
        raise PlanValidationError(
            f"{label} fields must be exactly {sorted(expected)}"
        )


class ModelPlanGenerator:
    """Create a validated plan using an existing provider; no tool calls are made."""

    def __init__(
        self, provider: ModelProvider, model: str, *,
        available_agents: Sequence[str] = (),
    ) -> None:
        if not isinstance(model, str) or not model.strip():
            raise ValueError("planner model must be a non-empty string")
        self.provider = provider
        self.model = model
        self.available_agents = tuple(available_agents)

    async def create_plan(
        self, goal: GoalSpec, observations: Sequence[Mapping[str, Any]]
    ) -> ExecutionPlan:
        prompt = {
            "goal": {
                "id": goal.id, "description": goal.description,
                "success_criteria": list(goal.success_criteria),
                "constraints": list(goal.constraints), "context": goal.context,
            },
            "observations": list(observations),
            "available_agents": list(self.available_agents),
            "output_schema": {
                "goal_id": "string",
                "steps": [{
                    "id": "unique string", "description": "bounded task",
                    "assigned_to": "registered agent", "depends_on": ["step IDs"],
                }],
            },
            "rules": [
                "Return only JSON, without Markdown fences.",
                "Never propose shell commands or executable code.",
                "Use only listed agent names when available_agents is non-empty.",
                "Keep the plan bounded and declare dependencies explicitly.",
            ],
        }
        response = await self.provider.complete(
            model=self.model,
            system="Create a safe, bounded, dependency-aware task plan. Return JSON only.",
            prompt=json.dumps(prompt, ensure_ascii=False, default=str),
        )
        data = _parse_object(response, "planner")
        _exact_keys(data, {"goal_id", "steps"}, "planner")
        if not isinstance(data["goal_id"], str) or not isinstance(data["steps"], list):
            raise PlanValidationError("planner goal_id must be a string and steps an array")
        steps: list[PlanStep] = []
        for index, item in enumerate(data["steps"]):
            if not isinstance(item, dict):
                raise PlanValidationError(f"planner step {index} must be an object")
            _exact_keys(item, {"id", "description", "assigned_to", "depends_on"}, f"step {index}")
            if not isinstance(item["depends_on"], list):
                raise PlanValidationError(f"step {index} depends_on must be an array")
            step = PlanStep(
                id=item["id"], description=item["description"],
                assigned_to=item["assigned_to"], depends_on=tuple(item["depends_on"]),
            )
            if self.available_agents and step.assigned_to not in self.available_agents:
                raise PlanValidationError(
                    f"step {step.id!r} references unregistered agent {step.assigned_to!r}"
                )
            steps.append(step)
        return ExecutionPlan(data["goal_id"], tuple(steps))


class ModelGoalEvaluator:
    """Evaluate goal completion from supplied evidence using a QAE provider."""

    def __init__(self, provider: ModelProvider, model: str) -> None:
        if not isinstance(model, str) or not model.strip():
            raise ValueError("evaluator model must be a non-empty string")
        self.provider = provider
        self.model = model

    async def evaluate(
        self, goal: GoalSpec, plan: ExecutionPlan,
        step_results: Sequence[StepExecutionResult],
    ) -> GoalEvaluation:
        prompt = {
            "goal": {
                "id": goal.id, "description": goal.description,
                "success_criteria": list(goal.success_criteria),
                "constraints": list(goal.constraints),
            },
            "plan": {
                "goal_id": plan.goal_id,
                "steps": [
                    {"id": step.id, "description": step.description,
                     "assigned_to": step.assigned_to, "depends_on": list(step.depends_on)}
                    for step in plan.steps
                ],
            },
            "step_results": [
                {"iteration": item.iteration, "step_id": item.step_id,
                 "agent_name": item.agent_name, "status": item.status,
                 "content": item.content, "error": item.error}
                for item in step_results
            ],
            "output_schema": {
                "completed": "boolean", "reason": "string", "feedback": "string"
            },
            "rule": "Mark completed true only when all success criteria are satisfied.",
        }
        response = await self.provider.complete(
            model=self.model,
            system="Evaluate goal completion strictly from evidence. Return JSON only.",
            prompt=json.dumps(prompt, ensure_ascii=False, default=str),
        )
        data = _parse_object(response, "evaluator")
        _exact_keys(data, {"completed", "reason", "feedback"}, "evaluator")
        return GoalEvaluation(data["completed"], data["reason"], data["feedback"])


class OrchestratorStepExecutor:
    """Adapt plan steps to the existing QAE AgentOrchestrator."""

    def __init__(self, orchestrator: AgentOrchestrator) -> None:
        self.orchestrator = orchestrator

    async def execute(
        self, goal: GoalSpec, step: PlanStep, *, iteration: int,
        previous_results: Sequence[StepExecutionResult],
    ) -> AgentResult:
        context = {
            **goal.context,
            "goal_id": goal.id,
            "goal_description": goal.description,
            "success_criteria": list(goal.success_criteria),
            "constraints": list(goal.constraints),
            "iteration": iteration,
            "step_id": step.id,
            "previous_results": [
                {"step_id": item.step_id, "status": item.status,
                 "content": item.content, "error": item.error}
                for item in previous_results
            ],
        }
        return await self.orchestrator.dispatch(AgentTask(
            id=f"{goal.id}:{iteration}:{step.id}",
            description=step.description,
            assigned_to=step.assigned_to,
            context=context,
        ))


async def _await_cancellable(
    awaitable: Awaitable[Any],
    cancel_event: asyncio.Event | None,
    *,
    timeout: float,
) -> Any:
    if cancel_event is not None and cancel_event.is_set():
        if inspect.iscoroutine(awaitable):
            awaitable.close()
        raise _RunCancelled

    operation = asyncio.ensure_future(awaitable)
    cancellation = (
        asyncio.create_task(cancel_event.wait()) if cancel_event is not None else None
    )
    waiters = {operation}
    if cancellation is not None:
        waiters.add(cancellation)
    try:
        done, _ = await asyncio.wait(
            waiters, timeout=timeout, return_when=asyncio.FIRST_COMPLETED
        )
        if not done:
            operation.cancel()
            await asyncio.gather(operation, return_exceptions=True)
            raise _DeadlineExceeded("goal execution budget exhausted")
        if cancellation is not None and cancellation in done and cancel_event.is_set():
            operation.cancel()
            await asyncio.gather(operation, return_exceptions=True)
            raise _RunCancelled
        return await operation
    finally:
        if cancellation is not None and not cancellation.done():
            cancellation.cancel()
            await asyncio.gather(cancellation, return_exceptions=True)
        if not operation.done():
            operation.cancel()
            await asyncio.gather(operation, return_exceptions=True)


class AutonomousAgentRuntime:
    """Bounded autonomous loop with optional durable iteration-boundary recovery."""

    def __init__(
        self, planner: PlanGenerator, executor: StepExecutor,
        evaluator: GoalEvaluator, *, approval: ApprovalHandler | None = None,
        event_sink: EventSink | None = None,
        repeated_failure_limit: int = 2,
    ) -> None:
        if (
            isinstance(repeated_failure_limit, bool)
            or not isinstance(repeated_failure_limit, int)
            or repeated_failure_limit < 1
        ):
            raise ValueError("repeated_failure_limit must be a positive integer")
        self.planner = planner
        self.executor = executor
        self.evaluator = evaluator
        self.approval = approval
        self.event_sink = event_sink
        self.repeated_failure_limit = repeated_failure_limit

    def _emit(
        self, event_type: str, goal_id: str, iteration: int, *,
        step_id: str | None = None, detail: Mapping[str, Any] | None = None,
    ) -> None:
        if self.event_sink is None:
            return
        try:
            self.event_sink(AutonomousEvent(
                event_type, goal_id, iteration, step_id, dict(detail or {})
            ))
        except Exception:
            pass

    async def _invoke(
        self, awaitable: Awaitable[Any], *, deadline: float,
        cancel_event: asyncio.Event | None,
    ) -> Any:
        remaining = deadline - asyncio.get_running_loop().time()
        if remaining <= 0:
            if inspect.iscoroutine(awaitable):
                awaitable.close()
            raise _DeadlineExceeded("goal execution budget exhausted")
        return await _await_cancellable(awaitable, cancel_event, timeout=remaining)

    async def _save_boundary(
        self, store: RunEnvelopeStore | None, goal: GoalSpec, *,
        deadline: float, iteration: int, executed: int,
        observations: Sequence[Mapping[str, Any]], plan: ExecutionPlan | None,
        results: Sequence[StepExecutionResult], evaluation: GoalEvaluation | None,
        failure_signature: tuple[tuple[str, str], ...] | None,
        failure_count: int,
        status: Literal["ready", "completed", "incomplete", "failed"],
        expected_revision: int,
    ) -> int:
        if store is None:
            return expected_revision
        remaining = deadline - asyncio.get_running_loop().time()
        if remaining <= 0:
            raise _DeadlineExceeded("goal execution budget exhausted before checkpoint")
        checkpoint = AutonomousCheckpoint(
            goal_id=goal.id, iteration=iteration, steps_executed=executed,
            observations=tuple(observations), plan=plan,
            step_results=tuple(results), evaluation=evaluation,
            repeated_failure_signature=failure_signature or (),
            repeated_failure_count=failure_count,
        )
        envelope = AutonomousRunEnvelope(
            goal, checkpoint, remaining_timeout_seconds=remaining, status=status
        )
        revision = await store.save(envelope, expected_revision=expected_revision)
        self._emit(
            "checkpoint_saved", goal.id, iteration,
            detail={"revision": revision, "status": status},
        )
        return revision

    async def run(
        self, goal: GoalSpec, *, cancel_event: asyncio.Event | None = None,
        store: RunEnvelopeStore | None = None, expected_revision: int = 0,
        journal: SQLiteStepExecutionJournal | None = None,
    ) -> AutonomousRunResult:
        """Start a goal and optionally persist each settled iteration boundary."""
        if not isinstance(goal, GoalSpec):
            raise TypeError("goal must be a GoalSpec")
        SQLiteCheckpointStore._validate_revision(expected_revision)
        if store is not None:
            if not callable(getattr(store, "load", None)) or not callable(
                getattr(store, "save", None)
            ):
                raise TypeError("store must implement the RunEnvelopeStore contract")
            try:
                stored = await store.load(goal.id)
                current_revision = 0 if stored is None else stored.revision
                if current_revision != expected_revision:
                    raise CheckpointConflictError(
                        f"run envelope revision conflict for {goal.id!r}: "
                        f"expected {expected_revision}, found {current_revision}"
                    )
            except Exception as error:
                self._emit("run_failed", goal.id, 1)
                return AutonomousRunResult(
                    goal.id, "failed", 0, 0, None, (), None,
                    f"{type(error).__name__}: {error}", expected_revision,
                )
        return await self._execute(
            goal, start_iteration=1,
            deadline=asyncio.get_running_loop().time() + float(goal.timeout_seconds),
            observations=[], results=[], plan=None, evaluation=None, executed=0,
            previous_failure_signature=None, repeated_failure_count=0,
            cancel_event=cancel_event, store=store, revision=expected_revision,
            journal=journal,
        )

    async def resume(
        self, goal_id: str, *, store: RunEnvelopeStore,
        allow_replay: bool = False,
        cancel_event: asyncio.Event | None = None,
        journal: SQLiteStepExecutionJournal | None = None,
    ) -> AutonomousRunResult:
        """Resume from a settled boundary, requiring explicit replay consent.

        A crash during the current iteration may occur after an external side
        effect but before its result is checkpointed. Replaying that iteration
        can duplicate the side effect; this method never opts in silently.
        """
        SQLiteCheckpointStore._validate_goal_id(goal_id)
        if not all(callable(getattr(store, name, None)) for name in ("load", "save")):
            raise TypeError("store must implement the RunEnvelopeStore contract")
        if allow_replay is not True:
            raise AutonomousError(
                "resume may replay an interrupted iteration; pass allow_replay=True "
                "only when executor side effects are idempotent or replay is acceptable"
            )
        stored = await store.load(goal_id)
        if stored is None:
            raise AutonomousError(f"no stored autonomous run exists for {goal_id!r}")
        envelope = stored.envelope
        if envelope.status != "ready":
            raise AutonomousError(
                f"run {goal_id!r} is not resumable (stored status: {envelope.status})"
            )
        checkpoint = envelope.checkpoint
        if checkpoint.iteration > envelope.goal.max_iterations:
            raise PlanValidationError("stored checkpoint exceeds the goal iteration budget")
        self._emit(
            "run_resumed", goal_id, checkpoint.iteration,
            detail={"revision": stored.revision, "replay_acknowledged": True},
        )
        return await self._execute(
            envelope.goal, start_iteration=checkpoint.iteration,
            deadline=asyncio.get_running_loop().time()
            + envelope.remaining_timeout_seconds,
            observations=list(checkpoint.observations),
            results=list(checkpoint.step_results), plan=checkpoint.plan,
            evaluation=checkpoint.evaluation, executed=checkpoint.steps_executed,
            previous_failure_signature=checkpoint.repeated_failure_signature or None,
            repeated_failure_count=checkpoint.repeated_failure_count,
            cancel_event=cancel_event, store=store, revision=stored.revision,
            journal=journal,
        )

    async def _execute(
        self, goal: GoalSpec, *, start_iteration: int, deadline: float,
        observations: list[Mapping[str, Any]], results: list[StepExecutionResult],
        plan: ExecutionPlan | None, evaluation: GoalEvaluation | None, executed: int,
        previous_failure_signature: tuple[tuple[str, str], ...] | None,
        repeated_failure_count: int, cancel_event: asyncio.Event | None,
        store: RunEnvelopeStore | None, revision: int,
        journal: SQLiteStepExecutionJournal | None,
    ) -> AutonomousRunResult:
        for iteration in range(start_iteration, goal.max_iterations + 1):
            try:
                plan = await self._invoke(
                    self.planner.create_plan(goal, tuple(observations)),
                    deadline=deadline, cancel_event=cancel_event,
                )
                if not isinstance(plan, ExecutionPlan) or plan.goal_id != goal.id:
                    raise PlanValidationError("planner returned an invalid plan or goal ID")
                ordered = plan.topological_steps()
                self._emit("plan_created", goal.id, iteration,
                           detail={"steps": len(ordered)})
                iteration_results: dict[str, StepExecutionResult] = {}

                for step in ordered:
                    blocked = [
                        dependency for dependency in step.depends_on
                        if not iteration_results[dependency].success
                    ]
                    if blocked:
                        item = StepExecutionResult(
                            iteration, step.id, step.assigned_to, "skipped",
                            error="dependency failed or skipped: " + ", ".join(blocked),
                        )
                        iteration_results[step.id] = item
                        results.append(item)
                        self._emit("step_skipped", goal.id, iteration, step_id=step.id)
                        continue
                    if executed >= goal.max_steps:
                        return AutonomousRunResult(
                            goal.id, "budget_exhausted", iteration, executed,
                            plan, tuple(results), evaluation,
                            "maximum step budget exhausted", revision if store else None,
                        )

                    if self.approval is not None:
                        approval = self.approval(goal, step, iteration)
                        if inspect.isawaitable(approval):
                            approval = await self._invoke(
                                approval, deadline=deadline, cancel_event=cancel_event
                            )
                        if not isinstance(approval, bool):
                            raise TypeError("approval handler must return a boolean")
                        if not approval:
                            self._emit("approval_denied", goal.id, iteration, step_id=step.id)
                            return AutonomousRunResult(
                                goal.id, "approval_denied", iteration, executed,
                                plan, tuple(results), evaluation,
                                f"approval denied for step {step.id!r}",
                                revision if store else None,
                            )

                    idempotency_key = hashlib.sha256(
                        f"{goal.id}\\0{iteration}\\0{step.id}".encode()
                    ).hexdigest()
                    if journal is not None:
                        entry = await journal.begin(
                            goal_id=goal.id, iteration=iteration, step_id=step.id,
                            description=step.description, agent_name=step.assigned_to,
                            idempotency_key=idempotency_key,
                        )
                        if entry.status in {"completed", "failed"}:
                            if entry.result is None:
                                raise StepJournalConflictError(
                                    "settled step journal entry has no result"
                                )
                            item = StepExecutionResult(
                                iteration, step.id, entry.result["agent_name"],
                                entry.result["status"], entry.result["content"],
                                entry.result.get("error"),
                            )
                            iteration_results[step.id] = item
                            results.append(item)
                            executed += 1
                            self._emit(
                                "step_recovered", goal.id, iteration, step_id=step.id,
                                detail={"idempotency_key": idempotency_key},
                            )
                            continue
                        if not entry.created:
                            raise UnresolvedStepIntentError(
                                f"step {step.id!r} has a durable intent without a result; "
                                "reconcile its external side effect before retrying"
                            )

                    self._emit(
                        "step_started", goal.id, iteration, step_id=step.id,
                        detail={"idempotency_key": idempotency_key},
                    )
                    try:
                        agent_result = await self._invoke(
                            self.executor.execute(
                                goal, step, iteration=iteration,
                                previous_results=tuple(results),
                            ),
                            deadline=deadline, cancel_event=cancel_event,
                        )
                        if not isinstance(agent_result, AgentResult):
                            raise TypeError("step executor must return an AgentResult")
                        item = StepExecutionResult(
                            iteration, step.id, agent_result.agent_name,
                            "completed" if agent_result.success else "failed",
                            agent_result.content,
                            None if agent_result.success else "agent reported failure",
                        )
                    except (_RunCancelled, _DeadlineExceeded):
                        raise
                    except Exception as error:
                        item = StepExecutionResult(
                            iteration, step.id, step.assigned_to, "failed",
                            error=f"{type(error).__name__}: {error}",
                        )
                    if journal is not None:
                        await journal.complete(
                            goal_id=goal.id, iteration=iteration, step_id=step.id,
                            result={
                                "agent_name": item.agent_name, "status": item.status,
                                "content": item.content, "error": item.error,
                            },
                        )
                    iteration_results[step.id] = item
                    results.append(item)
                    executed += 1
                    self._emit(
                        "step_completed" if item.success else "step_failed",
                        goal.id, iteration, step_id=step.id,
                    )

                evaluation = await self._invoke(
                    self.evaluator.evaluate(goal, plan, tuple(results)),
                    deadline=deadline, cancel_event=cancel_event,
                )
                if not isinstance(evaluation, GoalEvaluation):
                    raise TypeError("evaluator must return a GoalEvaluation")
                self._emit(
                    "goal_evaluated", goal.id, iteration,
                    detail={"completed": evaluation.completed},
                )

                failure_signature = tuple(sorted(
                    (item.step_id, item.error or "")
                    for item in iteration_results.values()
                    if item.status == "failed"
                ))
                if failure_signature:
                    if failure_signature == previous_failure_signature:
                        repeated_failure_count += 1
                    else:
                        previous_failure_signature = failure_signature
                        repeated_failure_count = 1
                else:
                    previous_failure_signature = None
                    repeated_failure_count = 0

                observations.append({
                    "iteration": iteration, "reason": evaluation.reason,
                    "feedback": evaluation.feedback,
                    "step_results": [
                        {"step_id": item.step_id, "status": item.status,
                         "content": item.content, "error": item.error}
                        for item in results
                    ],
                })

                if evaluation.completed:
                    revision = await self._save_boundary(
                        store, goal, deadline=deadline, iteration=iteration,
                        executed=executed, observations=observations, plan=plan,
                        results=results, evaluation=evaluation,
                        failure_signature=previous_failure_signature,
                        failure_count=repeated_failure_count, status="completed",
                        expected_revision=revision,
                    )
                    self._emit("run_completed", goal.id, iteration)
                    return AutonomousRunResult(
                        goal.id, "completed", iteration, executed, plan,
                        tuple(results), evaluation, None, revision if store else None,
                    )

                if failure_signature and repeated_failure_count >= self.repeated_failure_limit:
                    reason = (
                        "repeated step failure pattern reached "
                        f"{self.repeated_failure_limit} consecutive iterations"
                    )
                    self._emit(
                        "repeated_failure_detected", goal.id, iteration,
                        detail={"failure_count": repeated_failure_count,
                                "failed_steps": [item[0] for item in failure_signature]},
                    )
                    revision = await self._save_boundary(
                        store, goal, deadline=deadline, iteration=iteration,
                        executed=executed, observations=observations, plan=plan,
                        results=results, evaluation=evaluation,
                        failure_signature=previous_failure_signature,
                        failure_count=repeated_failure_count, status="failed",
                        expected_revision=revision,
                    )
                    return AutonomousRunResult(
                        goal.id, "failed", iteration, executed, plan,
                        tuple(results), evaluation, reason, revision if store else None,
                    )

                status = "ready" if iteration < goal.max_iterations else "incomplete"
                revision = await self._save_boundary(
                    store, goal, deadline=deadline, iteration=iteration + 1,
                    executed=executed, observations=observations, plan=plan,
                    results=results, evaluation=evaluation,
                    failure_signature=previous_failure_signature,
                    failure_count=repeated_failure_count, status=status,
                    expected_revision=revision,
                )
            except _RunCancelled:
                self._emit("run_cancelled", goal.id, iteration)
                return AutonomousRunResult(
                    goal.id, "cancelled", iteration, executed, plan,
                    tuple(results), evaluation, None, revision if store else None,
                )
            except _DeadlineExceeded:
                self._emit("run_budget_exhausted", goal.id, iteration)
                return AutonomousRunResult(
                    goal.id, "budget_exhausted", iteration, executed, plan,
                    tuple(results), evaluation, "goal execution timeout reached",
                    revision if store else None,
                )
            except Exception as error:
                self._emit("run_failed", goal.id, iteration)
                return AutonomousRunResult(
                    goal.id, "failed", iteration, executed, plan,
                    tuple(results), evaluation, f"{type(error).__name__}: {error}",
                    revision if store else None,
                )

        self._emit("run_incomplete", goal.id, goal.max_iterations)
        return AutonomousRunResult(
            goal.id, "incomplete", goal.max_iterations, executed, plan,
            tuple(results), evaluation,
            evaluation.reason if evaluation else "iteration budget exhausted",
            revision if store else None,
        )


__all__ = [
    "ApprovalHandler", "AutonomousAgentRuntime", "AutonomousCheckpoint",
    "AutonomousRunEnvelope", "AutonomousError", "CheckpointConflictError", "CheckpointStore",
    "RunEnvelopeStore", "SQLiteRunEnvelopeStore", "StoredAutonomousRunEnvelope",
    "AutonomousEvent", "AutonomousRunResult", "ExecutionPlan",
    "GoalEvaluation", "GoalEvaluator", "GoalSpec", "ModelGoalEvaluator",
    "ModelPlanGenerator", "OrchestratorStepExecutor", "PlanGenerator",
    "PlanStep", "PlanValidationError", "RunStatus", "StepExecutionResult",
    "SQLiteCheckpointStore", "StepExecutor", "StepStatus", "StoredAutonomousCheckpoint",
]
