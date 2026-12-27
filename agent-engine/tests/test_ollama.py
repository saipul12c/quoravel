import json
from unittest.mock import MagicMock, patch

import pytest

from qae import ModelError, OllamaProvider


@pytest.mark.asyncio
async def test_ollama_provider_parses_chat_response() -> None:
    response = MagicMock()
    response.read.return_value = json.dumps(
        {"message": {"role": "assistant", "content": "local response"}}
    ).encode()
    response.__enter__.return_value = response

    with patch("urllib.request.urlopen", return_value=response) as urlopen:
        provider = OllamaProvider()
        result = await provider.complete(
            model="qwen2.5:7b",
            system="Be helpful",
            prompt="Hello",
        )

    assert result == "local response"
    request = urlopen.call_args.args[0]
    assert request.full_url == "http://127.0.0.1:11434/api/chat"
    payload = json.loads(request.data.decode())
    assert payload["stream"] is False
    assert payload["messages"][1]["content"] == "Hello"


@pytest.mark.asyncio
async def test_ollama_provider_rejects_empty_model_output() -> None:
    response = MagicMock()
    response.read.return_value = b'{"message":{"content":" "}}'
    response.__enter__.return_value = response

    with patch("urllib.request.urlopen", return_value=response):
        with pytest.raises(ModelError, match="empty or invalid"):
            await OllamaProvider().complete(
                model="model",
                system="system",
                prompt="prompt",
            )


@pytest.mark.asyncio
async def test_ollama_provider_streams_newline_delimited_events() -> None:
    events = [
        {"message": {"role": "assistant", "content": "hello "}, "done": False},
        {"message": {"role": "assistant", "content": "world"}, "done": False},
        {"message": {"role": "assistant", "content": ""}, "done": True},
    ]
    response = MagicMock()
    response.__iter__.return_value = iter(
        [(json.dumps(event) + "\n").encode() for event in events]
    )
    response.__enter__.return_value = response

    with patch("urllib.request.urlopen", return_value=response) as urlopen:
        chunks = [
            chunk async for chunk in OllamaProvider().stream_complete(
                model="qwen2.5:7b", system="Be helpful", prompt="Hello"
            )
        ]

    assert chunks == ["hello ", "world"]
    payload = json.loads(urlopen.call_args.args[0].data.decode())
    assert payload["stream"] is True


@pytest.mark.asyncio
async def test_ollama_provider_rejects_invalid_stream_event() -> None:
    response = MagicMock()
    response.__iter__.return_value = iter([b"not-json\n"])
    response.__enter__.return_value = response

    with patch("urllib.request.urlopen", return_value=response):
        with pytest.raises(ModelError, match="invalid streaming event"):
            _ = [
                chunk async for chunk in OllamaProvider().stream_complete(
                    model="model", system="system", prompt="prompt"
                )
            ]
