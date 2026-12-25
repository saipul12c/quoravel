"""Dependency-free HTTP adapter for the local Quoravel Agent Engine."""
from __future__ import annotations

import asyncio
import hmac
import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any
from urllib.parse import urlsplit

from qae import ModelProvider, OllamaProvider

MAX_BODY_BYTES = 1_048_576
LOOPBACK_HOSTS = {"127.0.0.1", "localhost", "::1"}


def create_server(
    provider: ModelProvider,
    *,
    default_model: str,
    host: str = "127.0.0.1",
    port: int = 8765,
    api_key: str | None = None,
) -> ThreadingHTTPServer:
    if not default_model.strip():
        raise ValueError("default_model must not be empty")
    if not 0 <= port <= 65535:
        raise ValueError("port must be between 0 and 65535")
    if api_key is not None and not api_key.strip():
        raise ValueError("api_key must not be empty")
    if host not in LOOPBACK_HOSTS and api_key is None:
        raise ValueError("api_key is required when binding outside loopback")

    class Handler(BaseHTTPRequestHandler):
        server_version = "QuoravelAgentEngine/0.1"

        def _send(self, status: int, payload: dict[str, Any]) -> None:
            body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self) -> None:
            if urlsplit(self.path).path != "/health":
                self._send(404, {"error": {"message": "Not found"}})
                return
            self._send(200, {"ok": True, "service": "quoravel-agent-engine"})

        def do_POST(self) -> None:
            if urlsplit(self.path).path != "/v1/chat/completions":
                self._send(404, {"error": {"message": "Not found"}})
                return
            if api_key is not None:
                supplied = self.headers.get("Authorization", "")
                if not hmac.compare_digest(supplied, f"Bearer {api_key}"):
                    self._send(401, {"error": {"message": "Unauthorized"}})
                    return
            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                self._send(400, {"error": {"message": "Invalid Content-Length"}})
                return
            if length <= 0 or length > MAX_BODY_BYTES:
                status = 413 if length > MAX_BODY_BYTES else 400
                self._send(
                    status,
                    {"error": {"message": "Request body must be between 1 byte and 1 MiB"}},
                )
                return
            try:
                payload = json.loads(self.rfile.read(length).decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError):
                self._send(400, {"error": {"message": "Invalid JSON body"}})
                return
            if not isinstance(payload, dict):
                self._send(400, {"error": {"message": "JSON body must be an object"}})
                return

            model = payload.get("model") or default_model
            messages = payload.get("messages")
            if (
                not isinstance(model, str)
                or not model.strip()
                or not isinstance(messages, list)
                or not messages
            ):
                self._send(422, {"error": {"message": "model and non-empty messages are required"}})
                return
            if len(messages) > 100:
                self._send(422, {"error": {"message": "At most 100 messages are allowed"}})
                return

            system_parts: list[str] = []
            conversation: list[dict[str, str]] = []
            for item in messages:
                if not isinstance(item, dict):
                    self._send(422, {"error": {"message": "Each message must be an object"}})
                    return
                role, content = item.get("role"), item.get("content")
                if (
                    not isinstance(role, str)
                    or role not in {"system", "user", "assistant"}
                    or not isinstance(content, str)
                    or not content.strip()
                ):
                    self._send(422, {"error": {"message": "Message role/content is invalid"}})
                    return
                if role == "system":
                    system_parts.append(content)
                else:
                    conversation.append({"role": role, "content": content})
            if not conversation:
                self._send(
                    422,
                    {"error": {"message": "At least one user or assistant message is required"}},
                )
                return

            try:
                content = asyncio.run(provider.complete(
                    model=model,
                    system="\n\n".join(system_parts) or "You are a helpful assistant.",
                    prompt="\n\n".join(
                        f"{message['role'].upper()}: {message['content']}"
                        for message in conversation
                    ),
                ))
            except Exception:
                self._send(502, {"error": {"message": "Local model request failed"}})
                return
            self._send(200, {
                "id": "qae-local-completion",
                "object": "chat.completion",
                "model": model,
                "choices": [{
                    "index": 0,
                    "message": {"role": "assistant", "content": content},
                    "finish_reason": "stop",
                }],
                "usage": None,
            })

        def log_message(self, format: str, *args: Any) -> None:
            super().log_message(format, *args)

    return ThreadingHTTPServer((host, port), Handler)


def main() -> None:
    model = os.environ.get("QAE_MODEL", "qwen2.5:7b")
    host = os.environ.get("QAE_HOST", "127.0.0.1")
    port = int(os.environ.get("QAE_PORT", "8765"))
    server = create_server(
        OllamaProvider(os.environ.get("OLLAMA_BASE_URL", "http://127.0.0.1:11434")),
        default_model=model,
        host=host,
        port=port,
        api_key=os.environ.get("QAE_API_KEY") or None,
    )
    print(f"QAE HTTP API listening on http://{host}:{server.server_port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
