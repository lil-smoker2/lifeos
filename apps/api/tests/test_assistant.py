import asyncio
import json
from datetime import UTC, datetime, timedelta

from sqlalchemy import select

from app.models import AssistantMessage, User
from app.services import assistant as assistant_service


def test_assistant_receives_prompt_and_currency(client, auth_headers, monkeypatch):
    received = {}

    def fake_answer_prompt(db, user, prompt, currency, mode="agentic"):
        received.update(prompt=prompt, currency=currency, user_id=user.id, mode=mode)
        return "Assistant response"

    monkeypatch.setattr("app.api.assistant.answer_prompt", fake_answer_prompt)

    response = client.post(
        "/api/assistant",
        headers=auth_headers,
        json={"prompt": "  hy  ", "currency": "KES"},
    )

    assert response.status_code == 200
    assert response.json() == {"answer": "Assistant response"}
    assert received["prompt"] == "hy"
    assert received["currency"] == "KES"
    assert received["user_id"]
    assert received["mode"] == "agentic"


def test_assistant_uses_configured_online_provider(monkeypatch):
    class FakeResponse:
        def raise_for_status(self):
            pass

        def json(self):
            return {"choices": [{"message": {"content": "Hey! How can I help?"}}]}

    calls = []

    def fake_post(url, **kwargs):
        calls.append((url, kwargs))
        return FakeResponse()

    monkeypatch.setattr(assistant_service.settings, "ai_provider", "openai")
    monkeypatch.setattr(assistant_service.settings, "ai_api_key", "test-key")
    monkeypatch.setattr(assistant_service.settings, "ai_base_url", "https://model.example/v1")
    monkeypatch.setattr(assistant_service.settings, "ai_model", "test-model")
    monkeypatch.setattr("httpx.post", fake_post)

    answer = assistant_service.provider_answer(
        "hy",
        {"open_tasks": [], "learning": 0, "balance": 0, "notes": []},
        mode="agentic",
    )

    assert answer == "Hey! How can I help?"
    assert calls[0][0] == "https://model.example/v1/chat/completions"
    assert calls[0][1]["json"]["model"] == "test-model"
    assert calls[0][1]["json"]["messages"][-1] == {"role": "user", "content": "hy"}


def test_online_provider_streams_deltas_with_recent_chat_context(
    client,
    auth_headers,
    db_session,
    monkeypatch,
):
    class FakeResponse:
        def raise_for_status(self):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            pass

        async def aiter_lines(self):
            yield 'data: {"choices":[{"delta":{"content":"Hello"}}]}'
            yield 'data: {"choices":[{"delta":{"content":" there!"}}]}'
            yield "data: [DONE]"

    class FakeClient:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            pass

        def stream(self, method, url, **kwargs):
            calls.append((method, url, kwargs))
            return FakeResponse()

    calls = []

    monkeypatch.setattr(assistant_service.settings, "ai_provider", "openai")
    monkeypatch.setattr(assistant_service.settings, "ai_api_key", "test-key")
    monkeypatch.setattr(assistant_service.settings, "ai_base_url", "https://model.example/v1")
    monkeypatch.setattr(assistant_service.settings, "ai_model", "test-model")
    monkeypatch.setattr("httpx.AsyncClient", lambda **kwargs: FakeClient())

    async def collect():
        return [
            chunk
            async for chunk in assistant_service.stream_answer(
                "How are you?",
                {"open_tasks": [], "learning": 0, "balance": 0, "notes": []},
                "KES",
                [{"role": "user", "content": "Hi"}],
                db_session,
                db_session.scalar(select(User).where(User.name == "alice")),
                mode="agentic",
            )
        ]

    chunks = asyncio.run(collect())

    assert chunks == ["Hello", " there!"]
    assert calls[0][0:2] == ("POST", "https://model.example/v1/chat/completions")
    assert calls[0][2]["json"]["stream"] is True
    assert calls[0][2]["json"]["messages"][-2:] == [
        {"role": "user", "content": "Hi"},
        {"role": "user", "content": "How are you?"},
    ]


def test_assistant_reports_online_provider_failure(client, auth_headers, monkeypatch):
    def fail_answer_prompt(*args, **kwargs):
        raise assistant_service.AssistantProviderError("provider details are private")

    monkeypatch.setattr("app.api.assistant.answer_prompt", fail_answer_prompt)

    response = client.post(
        "/api/assistant",
        headers=auth_headers,
        json={"prompt": "hy", "currency": "KES"},
    )

    assert response.status_code == 502
    assert "configured AI provider" in response.json()["detail"]


def test_streaming_assistant_persists_timestamped_context(client, auth_headers, monkeypatch):
    seen_history = []

    async def fake_stream_answer(prompt, snapshot, currency, history, db, user, mode="agentic"):
        seen_history.append(history)
        yield "Hello"
        yield " there!"

    monkeypatch.setattr("app.api.assistant.stream_answer", fake_stream_answer)

    first = client.post(
        "/api/assistant/stream",
        headers=auth_headers,
        json={"prompt": "Hi", "currency": "KES"},
    )
    first_events = [json.loads(line) for line in first.text.splitlines()]

    assert first.status_code == 200
    assert [event.get("delta") for event in first_events if "delta" in event] == ["Hello", " there!"]
    assert seen_history == [[]]

    second = client.post(
        "/api/assistant/stream",
        headers=auth_headers,
        json={"prompt": "What did I say?", "currency": "KES"},
    )
    assert second.status_code == 200
    assert seen_history[1] == [
        {"role": "user", "content": "Hi"},
        {"role": "assistant", "content": "Hello there!"},
    ]

    history = client.get("/api/assistant/history", headers=auth_headers).json()["messages"]
    assert [message["role"] for message in history] == ["user", "assistant", "user", "assistant"]
    assert all(message["created_at"] for message in history)


def test_assistant_history_deletes_messages_past_30_days(client, auth_headers, db_session):
    user = db_session.scalar(select(User).where(User.name == "alice"))
    now = datetime.now(UTC)
    db_session.add_all([
        AssistantMessage(
            user_id=user.id,
            role="user",
            content="expired message",
            created_at=now - timedelta(days=30, seconds=1),
        ),
        AssistantMessage(
            user_id=user.id,
            role="user",
            content="recent message",
            created_at=now - timedelta(days=29),
        ),
    ])
    db_session.commit()

    response = client.get("/api/assistant/history", headers=auth_headers)

    assert response.status_code == 200
    assert [message["text"] for message in response.json()["messages"]] == ["recent message"]
