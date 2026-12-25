import json
from threading import Thread
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import pytest

from qae_http import create_server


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


def test_external_bind_requires_api_key() -> None:
    with pytest.raises(ValueError, match="api_key is required"):
        create_server(FakeProvider(), default_model="local-test", host="0.0.0.0")


def test_health_endpoint(server: str) -> None:
    with urlopen(f"{server}/health") as response:
        assert response.status == 200
        assert json.loads(response.read())["ok"] is True


def test_chat_completion_requires_bearer_token(server: str) -> None:
    request = Request(
        f"{server}/v1/chat/completions",
        data=json.dumps({"messages": [{"role": "user", "content": "Hello"}]}).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with pytest.raises(HTTPError) as error:
        urlopen(request)
    assert error.value.code == 401


def test_chat_completion_returns_openai_compatible_shape(server: str) -> None:
    request = Request(
        f"{server}/v1/chat/completions",
        data=json.dumps({"messages": [
            {"role": "system", "content": "Be concise"},
            {"role": "user", "content": "Hello"},
        ]}).encode(),
        headers={"Content-Type": "application/json", "Authorization": "Bearer test-secret"},
        method="POST",
    )
    with urlopen(request) as response:
        payload = json.loads(response.read())
    assert payload["object"] == "chat.completion"
    assert payload["choices"][0]["message"]["content"] == "Hello from QAE"
    assert payload["usage"] is None


def test_chat_completion_rejects_invalid_messages(server: str) -> None:
    request = Request(
        f"{server}/v1/chat/completions",
        data=b'{"messages":[{"role":"system","content":"only system"}]}',
        headers={"Content-Type": "application/json", "Authorization": "Bearer test-secret"},
        method="POST",
    )
    with pytest.raises(HTTPError) as error:
        urlopen(request)
    assert error.value.code == 422



def test_chat_completion_rejects_non_string_role(server: str) -> None:
    request = Request(
        f"{server}/v1/chat/completions",
        data=b'{"messages":[{"role":[],"content":"Hello"}]}',
        headers={"Content-Type": "application/json", "Authorization": "Bearer test-secret"},
        method="POST",
    )
    with pytest.raises(HTTPError) as error:
        urlopen(request)
    assert error.value.code == 422
