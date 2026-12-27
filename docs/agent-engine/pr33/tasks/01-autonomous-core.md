# Task 01 — Autonomous Agent Core

**Status:** IN_PROGRESS — first bounded execution slice is implemented and CI-verified.

## Before PR33
- AgentSpec, AgentTask, AgentResult, ModelProvider, AgentRuntime, ModelRouter, and AgentOrchestrator already existed.
- AgentRuntime performed one provider completion per task; there was no goal loop or validated plan graph.

## Completed in PR33
- Added qae_autonomous.py with GoalSpec, PlanStep, ExecutionPlan, GoalEvaluation, and result/event contracts.
- Added strict JSON ModelPlanGenerator and ModelGoalEvaluator.
- Added dependency validation and stable topological ordering.
- Added OrchestratorStepExecutor to reuse existing QAE dispatch.
- Added bounded Observe → Plan → Act → Evaluate, re-planning after incomplete evaluation, step/iteration/time budgets, cancellation, optional approval, and event callbacks.
- Added tests for completion, re-planning, dependency failure, approval, cancellation, deadlines, strict JSON, and provider compatibility.
- Verified 237 pytest items and Ruff across the six-job Python matrix.

## Remaining work
- Versioned plan/state schema and migrations.
- Bounded retries and repeated-failure detection.
- Durable pause/resume and token/tool budgets.
- Broader state-machine/property tests and provider integration tests.
- Host bridge integration with existing TypeScript packages.

## Acceptance
- Multi-step goals terminate within explicit budgets.
- Cycles, missing dependencies, invalid JSON, and duplicate JSON keys are rejected.
- Cancellation and approval stop execution safely.
- Existing one-shot AgentRuntime API remains unchanged.

## Mini note
> Context: one-shot dispatch existed. Finding: planning and evaluation were missing. Decision: add a separate autonomous layer and reuse the provider/orchestrator. Next: strengthen state, recovery, and integration without rewriting QAE foundations.
