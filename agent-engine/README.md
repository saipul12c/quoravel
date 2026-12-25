# Quoravel Agent Engine (QAE)

Local-first Python foundation for autonomous agents. QAE is developed in an isolated
subproject so it does not change Quoravel's existing TypeScript workspace, package
manifests, or CI workflows.

## Requirements

- Python 3.11+
- [Ollama](https://ollama.com/) for local inference
- A model pulled into Ollama, for example `ollama pull qwen2.5:7b`

## Install

From this directory:

```bash
python -m venv .venv
# Linux/macOS
source .venv/bin/activate
# Windows PowerShell: .venv\Scripts\Activate.ps1

python -m pip install --upgrade pip
python -m pip install -e ".[dev]"
```

## First local inference

Start Ollama, ensure the model is available, then run:

```python
import asyncio
from qae import AgentOrchestrator, AgentRuntime, AgentSpec, AgentTask, OllamaProvider

async def main():
    runtime = AgentRuntime(OllamaProvider(), default_model="qwen2.5:7b")
    agents = AgentOrchestrator(runtime)
    agents.register(AgentSpec(
        name="researcher",
        role="Research and analysis",
        system_prompt="You are a careful research assistant. State uncertainty clearly.",
    ))
    result = await agents.dispatch(AgentTask(
        id="task-001",
        description="Explain the key components of a safe multi-agent architecture.",
        assigned_to="researcher",
    ))
    print(result.content)

asyncio.run(main())
```

Ollama defaults to `http://127.0.0.1:11434`. Pass a different `base_url` to
`OllamaProvider` when required.

## Development

```bash
python -m pytest
python -m ruff check .
```

## Current scope and safety boundary

This is an early runtime slice: agent specifications, task/result contracts, an Ollama
chat adapter, and an in-process orchestrator. It does **not** yet provide durable task
queues, persistent memory, dynamic agent creation, tool execution, shell access, or a
sandbox. Model output is treated as untrusted text and is never executed.

The next milestones are persistent storage and memory, bounded orchestration, a
permissioned tool registry, isolated execution, and then an API/dashboard. Standalone
use is supported; a Quoravel integration adapter will be added only after its contract
is defined and tested.
