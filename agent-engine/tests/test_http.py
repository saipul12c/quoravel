import json
from http.client import HTTPConnection
from threading import Event, Thread
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

import pytest

from qae import NativeModelProvider
from qae_http import MAX_BODY_BYTES, create_server
from quoravel_model import (
    SGD,
    ByteTokenizer,
    Tensor,
    TransformerLanguageModel,
    save_model_artifact,
)


class FakeProvider:
    async def complete(self, *, model: str, system: str, prompt: str) -> str:
        assert model == "local-test"
        assert "Be concise" in system
        assert "USER: Hello" in prompt
        return "Hello from QAE"


@pytest.fixture
def server():
    instance = create_server(FakeProvider(), default_model="local-test", api_key="test-secret")
    thread = Thread(target=instance.serve_forever, daemon=True)
    thread.start()
    yield f"http://127.0.0.1:{instance.server_port}"
    instance.shutdown()
    instance.server_close()
    thread.join(timeout=2)


def post(server: str, body: bytes, headers: dict[str, str] | None = None):
    request_headers = {"Content-Type": "application/json", "Authorization": "Bearer test-secret"}
    request_headers.update(headers or {})
    request = Request(
        f"{server}/v1/chat/completions",
        data=body,
        headers=request_headers,
        method="POST",
    )
    return urlopen(request)


def test_external_bind_requires_api_key() -> None:
    with pytest.raises(ValueError, match="api_key is required"):
        create_server(FakeProvider(), default_model="local-test", host="0.0.0.0")


def test_server_rejects_overlong_default_model() -> None:
    with pytest.raises(ValueError, match="default_model"):
        create_server(FakeProvider(), default_model="m" * 201)


def test_health_endpoint(server: str) -> None:
    with urlopen(f"{server}/health") as response:
        assert response.status == 200
        assert json.loads(response.read())["ok"] is True


def test_chat_completion_requires_bearer_token(server: str) -> None:
    request = Request(
        f"{server}/v1/chat/completions",
        data=b'{"messages":[{"role":"user","content":"Hello"}]}',
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with pytest.raises(HTTPError) as error:
        urlopen(request)
    assert error.value.code == 401


def test_chat_completion_returns_openai_compatible_shape(server: str) -> None:
    with post(server, json.dumps({"messages": [
        {"role": "system", "content": "Be concise"},
        {"role": "user", "content": "Hello"},
    ]}).encode()) as response:
        payload = json.loads(response.read())
    assert payload["object"] == "chat.completion"
    assert payload["choices"][0]["message"]["content"] == "Hello from QAE"
    assert payload["usage"] is None


def test_chat_completion_rejects_invalid_messages(server: str) -> None:
    with pytest.raises(HTTPError) as error:
        post(server, b'{"messages":[{"role":"system","content":"only system"}]}')
    assert error.value.code == 422


def test_chat_completion_rejects_non_string_role(server: str) -> None:
    with pytest.raises(HTTPError) as error:
        post(server, b'{"messages":[{"role":[],"content":"Hello"}]}')
    assert error.value.code == 422


def test_chat_completion_rejects_non_json_content_type(server: str) -> None:
    with pytest.raises(HTTPError) as error:
        post(server, b'{"messages":[]}', {"Content-Type": "text/plain"})
    assert error.value.code == 415


def test_chat_completion_rejects_oversized_body(server: str) -> None:
    parsed = urlsplit(server)
    connection = HTTPConnection(parsed.hostname, parsed.port, timeout=2)
    connection.putrequest("POST", "/v1/chat/completions")
    connection.putheader("Content-Type", "application/json")
    connection.putheader("Authorization", "Bearer test-secret")
    connection.putheader("Content-Length", str(MAX_BODY_BYTES + 1))
    connection.endheaders()

    try:
        response = connection.getresponse()
        assert response.status == 413
        response.read()
    finally:
        connection.close()


def test_chat_completion_rejects_oversized_message(server: str) -> None:
    body = json.dumps({"messages": [{"role": "user", "content": "x" * 65_537}]}).encode()
    with pytest.raises(HTTPError) as error:
        post(server, body)
    assert error.value.code == 422


def test_chat_completion_rejects_overlong_model(server: str) -> None:
    body = json.dumps({
        "model": "m" * 201,
        "messages": [{"role": "user", "content": "Hi"}],
    }).encode()
    with pytest.raises(HTTPError) as error:
        post(server, body)
    assert error.value.code == 422


def test_chat_completion_limits_concurrent_inference() -> None:
    started = Event()
    release = Event()

    class BlockingProvider:
        async def complete(self, *, model: str, system: str, prompt: str) -> str:
            started.set()
            release.wait(timeout=3)
            return "completed"

    instance = create_server(
        BlockingProvider(),
        default_model="local-test",
        api_key="test-secret",
        max_concurrent_requests=1,
    )
    server_thread = Thread(target=instance.serve_forever, daemon=True)
    server_thread.start()
    url = f"http://127.0.0.1:{instance.server_port}"
    first_result: list[int] = []

    def first_request() -> None:
        try:
            with post(url, b'{"messages":[{"role":"user","content":"first"}]}') as response:
                first_result.append(response.status)
        except HTTPError as error:
            first_result.append(error.code)

    request_thread = Thread(target=first_request, daemon=True)
    request_thread.start()
    try:
        assert started.wait(timeout=2)
        with pytest.raises(HTTPError) as error:
            post(url, b'{"messages":[{"role":"user","content":"second"}]}')
        assert error.value.code == 503
        assert error.value.headers["Retry-After"] == "1"
    finally:
        release.set()
        request_thread.join(timeout=3)
        instance.shutdown()
        instance.server_close()
        server_thread.join(timeout=2)
    assert first_result == [200]


@pytest.mark.parametrize("limit", [0, -1, 1.5, True, "2"])
def test_server_rejects_invalid_concurrency_limit(limit) -> None:
    with pytest.raises(ValueError, match="max_concurrent_requests"):
        create_server(
            FakeProvider(), default_model="local-test", max_concurrent_requests=limit
        )


@pytest.mark.parametrize("port", [-1, 65536, 1.5, True, "8765"])
def test_server_rejects_invalid_port(port) -> None:
    with pytest.raises(ValueError, match="port"):
        create_server(FakeProvider(), default_model="local-test", port=port)


def test_server_rejects_invalid_host_and_api_key_types() -> None:
    with pytest.raises(ValueError, match="host"):
        create_server(FakeProvider(), default_model="local-test", host="")
    with pytest.raises(ValueError, match="api_key"):
        create_server(FakeProvider(), default_model="local-test", api_key=123)


def test_chat_completion_streams_server_sent_events(server: str) -> None:
    body = json.dumps({
        "stream": True,
        "messages": [
            {"role": "system", "content": "Be concise"},
            {"role": "user", "content": "Hello"},
        ],
    }).encode()
    with post(server, body) as response:
        payload = response.read().decode("utf-8")
        assert response.headers.get_content_type() == "text/event-stream"
    assert '"object": "chat.completion.chunk"' in payload
    assert '"content": "Hello from QAE"' in payload
    assert '"finish_reason": "stop"' in payload
    assert "data: [DONE]" in payload


def test_chat_completion_rejects_non_boolean_stream_flag(server: str) -> None:
    body = json.dumps({
        "stream": "yes",
        "messages": [{"role": "user", "content": "Hello"}],
    }).encode()
    with pytest.raises(HTTPError) as error:
        post(server, body)
    assert error.value.code == 422


def test_artifact_to_native_provider_to_http_streaming(tmp_path) -> None:
    tokenizer = ByteTokenizer()
    model = TransformerLanguageModel(
        tokenizer.vocab_size, 4, 2, 1, 8, 8, seed=5
    )
    model.language_head.weight.data = Tensor.zeros(model.language_head.weight.data.shape)
    assert model.language_head.bias is not None
    bias = [0.0] * model.vocab_size
    bias[ord("A")] = 5.0
    model.language_head.bias.data = Tensor.from_data(bias, (model.vocab_size,))
    optimizer = SGD(model.parameters(), learning_rate=0.01)
    artifact_path = tmp_path / "native-artifact"
    save_model_artifact(artifact_path, model, tokenizer, optimizer)
    provider = NativeModelProvider.from_artifact(
        str(artifact_path), max_new_tokens=2, do_sample=False
    )
    instance = create_server(provider, default_model="quoravel-native", api_key="test-secret")
    server_thread = Thread(target=instance.serve_forever, daemon=True)
    server_thread.start()
    try:
        body = json.dumps({
            "model": "quoravel-native",
            "stream": True,
            "messages": [{"role": "user", "content": "Say hello"}],
        }).encode()
        with post(f"http://127.0.0.1:{instance.server_port}", body) as response:
            payload = response.read().decode("utf-8")
        assert '"content": "A"' in payload
        assert "data: [DONE]" in payload
    finally:
        instance.shutdown()
        instance.server_close()
        server_thread.join(timeout=2)
