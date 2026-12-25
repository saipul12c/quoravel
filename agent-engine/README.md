# Quoravel Agent Engine (QAE)

Local-first Python foundation for autonomous agents. QAE lives in the separate
`agent-engine/` subproject, with its own packaging and Python CI workflow. The
TypeScript workspace remains independently installable; QAE integration is exposed
through the HTTP adapter and the `@quoravel/ai-core` provider.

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

The current Quoravel integration is deliberately limited to text inference: the QAE HTTP
API is consumed by the `QAEProvider` adapter in `@quoravel/ai-core`, with a working
example in `starters/default-app`. This does not imply integration with every AI
package in the monorepo. Persistent storage and memory, bounded orchestration, a
permissioned tool registry, isolated execution, and a broader API/dashboard remain
future milestones.


## HTTP API untuk integrasi Quoravel

QAE menyediakan endpoint chat-completions lokal agar aplikasi TypeScript Quoravel dapat menggunakan runtime Python melalui kontrak `@quoravel/ai-core`.

Jalankan server setelah Ollama aktif dan model tersedia:

```bash
QAE_MODEL=qwen2.5:7b QAE_API_KEY=change-this-local-secret python -m qae_http
```

Server default hanya bind ke `127.0.0.1:8765`. Atur `QAE_HOST` hanya bila memang perlu menerima koneksi dari host/container lain; bearer token wajib untuk bind non-loopback. Karena server bawaan memakai HTTP tanpa TLS, gunakan hanya pada jaringan privat tepercaya atau tempatkan di belakang reverse proxy TLS sebelum menerima koneksi jaringan yang tidak tepercaya. Endpoint:

- `GET /health` — health check.
- `POST /v1/chat/completions` — request JSON berisi `model` dan `messages` (role system/user/assistant).

Batas request adalah 1 MiB dan 100 pesan. Endpoint tidak mengaktifkan CORS, streaming, tool execution, atau shell. Statistik token belum disediakan oleh adapter Ollama sehingga `usage` bernilai null.

### Menghubungkan website starter

Starter `starters/default-app` memakai adapter `QAEProvider` melalui `@quoravel/ai-core`. Atur environment server:

```dotenv
QAE_BASE_URL=http://127.0.0.1:8765
QAE_MODEL=qwen2.5:7b
QAE_API_KEY=change-this-local-secret
```

Endpoint aplikasi `POST /api/ai/chat` dilindungi autentikasi session, CSRF middleware global, dan rate limit. Kirim JSON `{ "prompt": "..." }`; API mengembalikan `{ "ok": true, "data": { "content": "..." } }`. Jalankan QAE terpisah dari proses Node.js, lalu jalankan starter seperti biasa.
