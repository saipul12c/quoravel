"""Queue-to-autonomous-runtime adapter with explicit replay and durable recovery gates."""
from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from qae_autonomous import (
    AutonomousAgentRuntime,
    AutonomousRunResult,
    GoalSpec,
    RunEnvelopeStore,
)
from qae_step_journal import SQLiteStepExecutionJournal
from qae_task_queue import QueuedTask, SQLiteTaskQueue


class AutonomousTaskPayloadError(ValueError):
    """A queued autonomous-goal payload is malformed or mismatched."""


def _goal_payload(goal: GoalSpec) -> dict[str, Any]:
    return {
        "id": goal.id,
        "description": goal.description,
        "success_criteria": list(goal.success_criteria),
        "constraints": list(goal.constraints),
        "context": goal.context,
        "max_iterations": goal.max_iterations,
        "max_steps": goal.max_steps,
        "timeout_seconds": goal.timeout_seconds,
    }


async def enqueue_autonomous_goal(
    queue: SQLiteTaskQueue,
    goal: GoalSpec,
    *,
    allow_replay: bool = False,
    max_attempts: int = 3,
) -> QueuedTask:
    """Enqueue one durable run; task identity is deliberately the goal/run ID."""
    if not isinstance(goal, GoalSpec):
        raise TypeError("goal must be a GoalSpec")
    if not isinstance(allow_replay, bool):
        raise TypeError("allow_replay must be a boolean")
    return await queue.enqueue(
        task_id=goal.id,
        goal_id=goal.id,
        payload={
            "schema_version": 1,
            "goal": _goal_payload(goal),
            "allow_replay": allow_replay,
        },
        max_attempts=max_attempts,
    )


class AutonomousGoalTaskHandler:
    """Adapt leased queue records to the durable autonomous runtime.

    A ready envelope is resumed only when the original queue payload explicitly
    opted into replay. A terminal envelope is returned as-is, covering a worker
    crash after runtime persistence but before queue completion.
    """

    def __init__(
        self,
        runtime: AutonomousAgentRuntime,
        store: RunEnvelopeStore,
        journal: SQLiteStepExecutionJournal,
    ) -> None:
        if not isinstance(runtime, AutonomousAgentRuntime):
            raise TypeError("runtime must be an AutonomousAgentRuntime")
        if not all(callable(getattr(store, name, None)) for name in ("load", "save")):
            raise TypeError("store must implement the run-envelope store contract")
        if not isinstance(journal, SQLiteStepExecutionJournal):
            raise TypeError("journal must be a SQLiteStepExecutionJournal")
        self.runtime = runtime
        self.store = store
        self.journal = journal

    @staticmethod
    def _parse_goal(payload: Mapping[str, object]) -> tuple[GoalSpec, bool]:
        if set(payload) != {"schema_version", "goal", "allow_replay"}:
            raise AutonomousTaskPayloadError("task payload fields are invalid")
        version = payload["schema_version"]
        if isinstance(version, bool) or not isinstance(version, int) or version != 1:
            raise AutonomousTaskPayloadError("unsupported autonomous task schema version")
        allow_replay = payload["allow_replay"]
        if not isinstance(allow_replay, bool):
            raise AutonomousTaskPayloadError("allow_replay must be a boolean")
        raw = payload["goal"]
        expected = {
            "id", "description", "success_criteria", "constraints", "context",
            "max_iterations", "max_steps", "timeout_seconds",
        }
        if not isinstance(raw, Mapping) or set(raw) != expected:
            raise AutonomousTaskPayloadError("goal fields are invalid")
        if not isinstance(raw["success_criteria"], list):
            raise AutonomousTaskPayloadError("success_criteria must be an array")
        if not isinstance(raw["constraints"], list):
            raise AutonomousTaskPayloadError("constraints must be an array")
        if not isinstance(raw["context"], Mapping):
            raise AutonomousTaskPayloadError("context must be an object")
        try:
            goal = GoalSpec(
                id=raw["id"],
                description=raw["description"],
                success_criteria=tuple(raw["success_criteria"]),
                constraints=tuple(raw["constraints"]),
                context=dict(raw["context"]),
                max_iterations=raw["max_iterations"],
                max_steps=raw["max_steps"],
                timeout_seconds=raw["timeout_seconds"],
            )
        except (TypeError, ValueError) as error:
            raise AutonomousTaskPayloadError(f"invalid goal: {error}") from error
        return goal, allow_replay

    @staticmethod
    def _result_payload(result: AutonomousRunResult) -> dict[str, object]:
        return {
            "goal_id": result.goal_id,
            "status": result.status,
            "iterations": result.iterations,
            "steps_executed": result.steps_executed,
            "checkpoint_revision": result.checkpoint_revision,
            "error": result.error,
            "step_results": [
                {
                    "iteration": item.iteration,
                    "step_id": item.step_id,
                    "agent_name": item.agent_name,
                    "status": item.status,
                    "content": item.content,
                    "error": item.error,
                }
                for item in result.step_results
            ],
        }

    async def __call__(self, task: QueuedTask) -> Mapping[str, object]:
        if not isinstance(task.payload, Mapping):
            raise AutonomousTaskPayloadError("queued payload must be an object")
        goal, allow_replay = self._parse_goal(task.payload)
        if task.task_id != goal.id or task.goal_id != goal.id:
            raise AutonomousTaskPayloadError(
                "queue task_id, queue goal_id, and payload goal id must match"
            )

        stored = await self.store.load(goal.id)
        if stored is None:
            result = await self.runtime.run(
                goal, store=self.store, expected_revision=0, journal=self.journal
            )
            return self._result_payload(result)

        envelope = stored.envelope
        if envelope.goal != goal:
            raise AutonomousTaskPayloadError("queued goal differs from persisted run identity")
        if envelope.status == "ready":
            if not allow_replay:
                return {
                    "goal_id": goal.id,
                    "status": "failed",
                    "iterations": envelope.checkpoint.iteration,
                    "steps_executed": envelope.checkpoint.steps_executed,
                    "checkpoint_revision": stored.revision,
                    "error": (
                        "stored run requires replay; enqueue with allow_replay=True "
                        "only when side effects are idempotent or replay is acceptable"
                    ),
                    "step_results": [],
                }
            result = await self.runtime.resume(
                goal.id, store=self.store, allow_replay=True, journal=self.journal
            )
            return self._result_payload(result)

        checkpoint = envelope.checkpoint
        recovered = AutonomousRunResult(
            goal_id=goal.id,
            status=envelope.status,
            iterations=checkpoint.iteration,
            steps_executed=checkpoint.steps_executed,
            plan=checkpoint.plan,
            step_results=checkpoint.step_results,
            evaluation=checkpoint.evaluation,
            checkpoint_revision=stored.revision,
        )
        return self._result_payload(recovered)
