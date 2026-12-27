"""Bounded, provider-agnostic autonomous goal execution for QAE.

The loop plans and evaluates structured subtasks, then delegates execution to an
injected executor. It never runs model-generated shell commands or code.
"""
from __future__ import annotations

import asyncio
import inspect
import json
import math
from collections.abc import Awaitable, Callable, Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any, Literal, Protocol

from qae import AgentOrchestrator, AgentResult, AgentTask, ModelProvider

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
    """Bounded Observe → Plan → Act → Evaluate loop over injected QAE contracts."""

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
            # Event sinks are observers, not part of the execution control plane.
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
        return await _await_cancellable(
            awaitable, cancel_event, timeout=remaining
        )

    async def run(
        self, goal: GoalSpec, *, cancel_event: asyncio.Event | None = None
    ) -> AutonomousRunResult:
        if not isinstance(goal, GoalSpec):
            raise TypeError("goal must be a GoalSpec")
        deadline = asyncio.get_running_loop().time() + float(goal.timeout_seconds)
        observations: list[Mapping[str, Any]] = []
        results: list[StepExecutionResult] = []
        plan: ExecutionPlan | None = None
        evaluation: GoalEvaluation | None = None
        executed = 0
        previous_failure_signature: tuple[tuple[str, str], ...] | None = None
        repeated_failure_count = 0

        for iteration in range(1, goal.max_iterations + 1):
            try:
                plan = await self._invoke(
                    self.planner.create_plan(goal, tuple(observations)),
                    deadline=deadline, cancel_event=cancel_event,
                )
                if not isinstance(plan, ExecutionPlan) or plan.goal_id != goal.id:
                    raise PlanValidationError("planner returned an invalid plan or goal ID")
                ordered = plan.topological_steps()
                self._emit("plan_created", goal.id, iteration, detail={"steps": len(ordered)})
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
                            plan, tuple(results), evaluation, "maximum step budget exhausted",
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
                            )

                    self._emit("step_started", goal.id, iteration, step_id=step.id)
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
                if evaluation.completed:
                    self._emit("run_completed", goal.id, iteration)
                    return AutonomousRunResult(
                        goal.id, "completed", iteration, executed,
                        plan, tuple(results), evaluation,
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
                    if repeated_failure_count >= self.repeated_failure_limit:
                        reason = (
                            "repeated step failure pattern reached "
                            f"{self.repeated_failure_limit} consecutive iterations"
                        )
                        self._emit(
                            "repeated_failure_detected", goal.id, iteration,
                            detail={"failure_count": repeated_failure_count,
                                    "failed_steps": [item[0] for item in failure_signature]},
                        )
                        return AutonomousRunResult(
                            goal.id, "failed", iteration, executed,
                            plan, tuple(results), evaluation, reason,
                        )
                else:
                    previous_failure_signature = None
                    repeated_failure_count = 0

                observations.append({
                    "iteration": iteration,
                    "reason": evaluation.reason,
                    "feedback": evaluation.feedback,
                    "step_results": [
                        {"step_id": item.step_id, "status": item.status,
                         "content": item.content, "error": item.error}
                        for item in results
                    ],
                })
            except _RunCancelled:
                self._emit("run_cancelled", goal.id, iteration)
                return AutonomousRunResult(
                    goal.id, "cancelled", iteration, executed,
                    plan, tuple(results), evaluation,
                )
            except _DeadlineExceeded:
                self._emit("run_budget_exhausted", goal.id, iteration)
                return AutonomousRunResult(
                    goal.id, "budget_exhausted", iteration, executed,
                    plan, tuple(results), evaluation, "goal execution timeout reached",
                )
            except Exception as error:
                self._emit("run_failed", goal.id, iteration)
                return AutonomousRunResult(
                    goal.id, "failed", iteration, executed,
                    plan, tuple(results), evaluation,
                    f"{type(error).__name__}: {error}",
                )

        self._emit("run_incomplete", goal.id, goal.max_iterations)
        return AutonomousRunResult(
            goal.id, "incomplete", goal.max_iterations, executed,
            plan, tuple(results), evaluation,
            evaluation.reason if evaluation else "iteration budget exhausted",
        )


__all__ = [
    "ApprovalHandler", "AutonomousAgentRuntime", "AutonomousError",
    "AutonomousEvent", "AutonomousRunResult", "ExecutionPlan",
    "GoalEvaluation", "GoalEvaluator", "GoalSpec", "ModelGoalEvaluator",
    "ModelPlanGenerator", "OrchestratorStepExecutor", "PlanGenerator",
    "PlanStep", "PlanValidationError", "RunStatus", "StepExecutionResult",
    "StepExecutor", "StepStatus",
]
