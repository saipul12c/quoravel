"""Dependency-free HTTP adapter for the local Quoravel Agent Engine."""
from __future__ import annotations

import asyncio
import hmac
import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import BoundedSemaphore
from typing import Any
from urllib.parse import urlsplit

from qae import ModelProvider, OllamaProvider

MAX_BODY_BYTES = 1_048_576
MAX_MESSAGES = 100
MAX_MODEL_CHARS = 200
MAX_MESSAGE_CHARS = 65_536
REQUEST_READ_TIMEOUT_SECONDS = 10
LOOPBACK_HOSTS = {"127.0.0.1", "localhost", "::1"}


def create_server(
    provider: ModelProvider,
    *,
    default_model: str,
    host: str = "127.0.0.1",
    port: int = 8765,
    api_key: str | None = None,
    max_concurrent_requests: int = 2,
) -> ThreadingHTTPServer:
    if not isinstance(default_model, str) or not default_model.strip():
        raise ValueError("default_model must not be empty")
    if len(default_model) > MAX_MODEL_CHARS:
        raise ValueError(f"default_model must be at most {MAX_MODEL_CHARS} characters")
    if (
        isinstance(max_concurrent_requests, bool)
        or not isinstance(max_concurrent_requests, int)
        or max_concurrent_requests < 1
    ):
        raise ValueError("max_concurrent_requests must be a positive integer")
    if isinstance(port, bool) or not isinstance(port, int) or not 0 <= port <= 65535:
        raise ValueError("port must be an integer between 0 and 65535")
    if not isinstance(host, str) or not host.strip():
        raise ValueError("host must be a non-empty string")
    if api_key is not None and (not isinstance(api_key, str) or not api_key.strip()):
        raise ValueError("api_key must be a non-empty string")
    if host not in LOOPBACK_HOSTS and api_key is None:
        raise ValueError("api_key is required when binding outside loopback")

    inference_slots = BoundedSemaphore(max_concurrent_requests)

    class Handler(BaseHTTPRequestHandler):
        server_version = "QuoravelAgentEngine/0.1"

        def _send(self, status: int, payload: dict[str, Any]) -> None:
            body = json.dumps(payload, ensure_ascii=False).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def _send_busy(self) -> None:
            body = json.dumps({"error": {"message": "Local model is busy; retry shortly"}}).encode()
            self.send_response(503)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Retry-After", "1")
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass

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

            if self.headers.get("Transfer-Encoding") is not None:
                self._send(400, {"error": {"message": "Transfer-Encoding is not supported"}})
                return
            if len(self.headers.get_all("Content-Length", [])) != 1:
                self._send(
                    400,
                    {"error": {"message": "A single Content-Length header is required"}},
                )
                return
            if self.headers.get_content_type() != "application/json":
                self._send(415, {"error": {"message": "Content-Type must be application/json"}})
                return
            try:
                length = int(self.headers.get("Content-Length", ""))
            except ValueError:
                self._send(400, {"error": {"message": "Invalid Content-Length"}})
                return
            if length <= 0:
                self._send(400, {"error": {"message": "Request body must not be empty"}})
                return
            if length > MAX_BODY_BYTES:
                self._send(413, {"error": {"message": "Request body exceeds 1 MiB"}})
                return

            self.connection.settimeout(REQUEST_READ_TIMEOUT_SECONDS)
            try:
                raw_body = self.rfile.read(length)
            except (TimeoutError, OSError):
                self._send(408, {"error": {"message": "Timed out reading request body"}})
                return
            if len(raw_body) != length:
                self._send(400, {"error": {"message": "Request body is incomplete"}})
                return
            try:
                payload = json.loads(raw_body.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError):
                self._send(400, {"error": {"message": "Invalid JSON body"}})
                return
            if not isinstance(payload, dict):
                self._send(400, {"error": {"message": "JSON body must be an object"}})
                return
            stream_requested = payload.get("stream", False)
            if not isinstance(stream_requested, bool):
                self._send(422, {"error": {"message": "stream must be a boolean"}})
                return

            model = payload.get("model", default_model)
            messages = payload.get("messages")
            if (
                not isinstance(model, str)
                or not model.strip()
                or len(model) > MAX_MODEL_CHARS
                or not isinstance(messages, list)
                or not messages
            ):
                self._send(422, {"error": {"message": "model and non-empty messages are required"}})
                return
            if len(messages) > MAX_MESSAGES:
                self._send(
                    422,
                    {"error": {"message": f"At most {MAX_MESSAGES} messages are allowed"}},
                )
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
                    or len(content) > MAX_MESSAGE_CHARS
                ):
                    self._send(
                        422,
                        {"error": {"message": "Message role/content is invalid or too long"}},
                    )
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

            if not inference_slots.acquire(blocking=False):
                self._send_busy()
                return
            system = "\n\n".join(system_parts) or "You are a helpful assistant."
            prompt = "\n\n".join(
                f"{message['role'].upper()}: {message['content']}"
                for message in conversation
            )
            if stream_requested:
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream; charset=utf-8")
                self.send_header("Cache-Control", "no-cache, no-transform")
                self.send_header("X-Accel-Buffering", "no")
                self.end_headers()

                def write_event(data: str) -> None:
                    self.wfile.write(f"data: {data}\n\n".encode())
                    self.wfile.flush()

                async def emit_stream() -> None:
                    stream_method = getattr(provider, "stream_complete", None)
                    try:
                        if callable(stream_method):
                            iterator = stream_method(model=model, system=system, prompt=prompt)
                            try:
                                async for content in iterator:
                                    if not isinstance(content, str):
                                        raise TypeError("Streaming providers must yield text")
                                    if not content:
                                        continue
                                    write_event(json.dumps({
                                        "id": "qae-local-completion",
                                        "object": "chat.completion.chunk",
                                        "model": model,
                                        "choices": [{
                                            "index": 0,
                                            "delta": {"content": content},
                                            "finish_reason": None,
                                        }],
                                    }, ensure_ascii=False))
                            finally:
                                close = getattr(iterator, "aclose", None)
                                if callable(close):
                                    await close()
                        else:
                            content = await provider.complete(
                                model=model, system=system, prompt=prompt
                            )
                            if not isinstance(content, str) or not content.strip():
                                raise ValueError("Provider returned an invalid response")
                            write_event(json.dumps({
                                "id": "qae-local-completion",
                                "object": "chat.completion.chunk",
                                "model": model,
                                "choices": [{
                                    "index": 0,
                                    "delta": {"content": content},
                                    "finish_reason": None,
                                }],
                            }, ensure_ascii=False))
                        write_event(json.dumps({
                            "id": "qae-local-completion",
                            "object": "chat.completion.chunk",
                            "model": model,
                            "choices": [{
                                "index": 0,
                                "delta": {},
                                "finish_reason": "stop",
                            }],
                        }))
                        write_event("[DONE]")
                    except (BrokenPipeError, ConnectionResetError, OSError):
                        # A disconnected client stops requesting further tokens.
                        return
                    except Exception:
                        try:
                            write_event(json.dumps({
                                "error": {"message": "Local model request failed"}
                            }))
                            write_event("[DONE]")
                        except (BrokenPipeError, ConnectionResetError, OSError):
                            pass

                try:
                    asyncio.run(emit_stream())
                finally:
                    inference_slots.release()
                return

            try:
                try:
                    content = asyncio.run(provider.complete(
                        model=model, system=system, prompt=prompt
                    ))
                except Exception:
                    self._send(502, {"error": {"message": "Local model request failed"}})
                    return
            finally:
                inference_slots.release()
            if not isinstance(content, str) or not content.strip():
                self._send(502, {"error": {"message": "Local model returned an invalid response"}})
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
