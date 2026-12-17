"""Coach's reply arrives as it's written (CO-12, DEV-375). Tests are named after the rules they prove.

R1 Everywhere Coach replies in the app, the reply's words appear as they are written.
R2 Until the first words arrive, a short status line says what Coach is doing; when a tool call starts, it says so.
R3 The face and follow-up tags never show as text; the face can change when its tag arrives.
R4 If streaming fails, the reply still arrives whole, as today.
R5 The finished reply (text, face, follow-ups, suggested actions) is the same as today's.
Safety: the streamed chat is the learner's own, so another learner is refused exactly as POST /hub/advisor refuses them.
"""

import asyncio
import json
from datetime import datetime

import httpx
import pytest
from fastapi import FastAPI
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.testclient import TestClient

from src.core.events.database import get_db_session
from src.routers import hub as hub_router
from src.routers import hub_stream
from src.security.auth import get_current_user
from src.services.coach import reply_stream
from src.services.coach.emotes import with_reply_emote
from src.services.coach.output_limits import bound_advisor_text
from src.services.hub_advisor import AdvisorMessage, AnthropicMessagesProvider, OpenAIResponsesProvider
from src.tests import test_coach_memory as base
from src.tests.test_coach_memory import LEARNER, ORG, OTHER, _message
from src.tests.test_coach_memory_after_reply import _route

db = base.db  # the shared fixture

RAW = "[face:cheer] Nice work on the résumé.\nNext, pick two places to apply.\n[follow-up: Show me an example]\n[follow-up: Which places?]"
VISIBLE = "Nice work on the résumé.\nNext, pick two places to apply."


def _sse(events: list[dict]) -> bytes:
    return "".join(f"event: {event.get('type')}\ndata: {json.dumps(event)}\n\n" for event in events).encode()


def _openai_events(text: str, tool: str | None = None, final: bool = True) -> list[dict]:
    output = [{"type": "message", "content": [{"type": "output_text", "text": text}]}]
    events: list[dict] = [{"type": "response.created", "response": {}}]
    if tool:
        call = {"type": "function_call", "name": tool, "call_id": "c1", "arguments": json.dumps({"destination": "plans"})}
        events.append({"type": "response.output_item.added", "item": {**call, "arguments": ""}})
        output.append(call)
    events += [{"type": "response.output_text.delta", "delta": piece} for piece in _pieces(text)]
    if final:
        events.append({"type": "response.completed", "response": {"model": "gpt-test", "output": output, "usage": {"input_tokens": 9, "output_tokens": 7}}})
    return events


def _openai_whole(text: str, tool: str | None = None) -> dict:
    return _openai_events(text, tool)[-1]["response"]


def _pieces(text: str, size: int = 5) -> list[str]:
    return [text[index:index + size] for index in range(0, len(text), size)]


def _transport(stream_events: list[dict] | None, whole: dict, seen: list) -> httpx.MockTransport:
    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        seen.append(bool(body.get("stream")))
        if body.get("stream") and stream_events is not None:
            return httpx.Response(200, content=_sse(stream_events), headers={"content-type": "text/event-stream"})
        return httpx.Response(200, json=whole)
    return httpx.MockTransport(handler)


async def _respond(provider, events: list[dict] | None):
    sink: list[dict] = []
    token = reply_stream.attach(sink.append) if events is not None else None
    try:
        result = await provider.respond([AdvisorMessage(role="user", content="What next?")], "x" * 64)
    finally:
        if token is not None:
            reply_stream._sink.reset(token)
    return with_reply_emote(result, bound_advisor_text), sink


def _shown(sink: list[dict]) -> str:
    text = ""
    for event in sink:
        if event["type"] == "text":
            text = event["text"]
        elif event["type"] == "delta":
            text += event["text"]
    return text


def _openai(events: list[dict] | None, whole: dict, seen: list) -> OpenAIResponsesProvider:
    return OpenAIResponsesProvider("sk-test", "gpt-test", client=httpx.AsyncClient(transport=_transport(events, whole, seen)))


# R1 ------------------------------------------------------------------------------------------------------------


def test_co12_r1_openai_words_arrive_as_they_are_written():
    seen: list = []
    result, sink = asyncio.run(_respond(_openai(_openai_events(RAW), _openai_whole(RAW), seen), _openai_events(RAW)))
    deltas = [event for event in sink if event["type"] in {"text", "delta"}]
    assert seen == [True] and len(deltas) > 5
    assert _shown(sink) == VISIBLE == result.text


def test_co12_r1_anthropic_words_arrive_as_they_are_written():
    events = [
        {"type": "message_start", "message": {"model": "claude-test", "role": "assistant", "content": [], "usage": {"input_tokens": 9}}},
        {"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}},
        *({"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": piece}} for piece in _pieces(RAW)),
        {"type": "content_block_stop", "index": 0},
        {"type": "content_block_start", "index": 1, "content_block": {"type": "tool_use", "id": "t1", "name": "suggest_navigation", "input": {}}},
        {"type": "content_block_delta", "index": 1, "delta": {"type": "input_json_delta", "partial_json": '{"destin'}},
        {"type": "content_block_delta", "index": 1, "delta": {"type": "input_json_delta", "partial_json": 'ation": "plans"}'}},
        {"type": "content_block_stop", "index": 1},
        {"type": "message_delta", "delta": {"stop_reason": "end_turn"}, "usage": {"output_tokens": 7}},
        {"type": "message_stop"},
    ]
    whole = {"model": "claude-test", "content": [{"type": "text", "text": RAW}, {"type": "tool_use", "id": "t1", "name": "suggest_navigation", "input": {"destination": "plans"}}],
             "stop_reason": "end_turn", "usage": {"input_tokens": 9, "output_tokens": 7}}
    seen: list = []
    provider = AnthropicMessagesProvider("sk-test", "claude-test", client=httpx.AsyncClient(transport=_transport(events, whole, seen)))
    streamed, sink = asyncio.run(_respond(provider, events))
    seen_whole: list = []
    plain, _ = asyncio.run(_respond(AnthropicMessagesProvider("sk-test", "claude-test", client=httpx.AsyncClient(transport=_transport(None, whole, seen_whole))), None))
    assert seen == [True] and seen_whole == [False]
    assert _shown(sink) == VISIBLE
    assert streamed == plain  # R5 for Anthropic too


# R2 ------------------------------------------------------------------------------------------------------------


def test_co12_r2_a_status_line_says_what_coach_is_doing_until_words_arrive():
    events = _openai_events(RAW, tool="suggest_navigation")
    _, sink = asyncio.run(_respond(_openai(events, _openai_whole(RAW, "suggest_navigation"), []), events))
    statuses = [event["text"] for event in sink if event["type"] == "status"]
    assert statuses[:2] == ["Thinking…", "Finding the right page…"]
    first_words = next(index for index, event in enumerate(sink) if event["type"] in {"text", "delta"})
    assert all(event["type"] in {"status", "face"} for event in sink[:first_words])
    assert reply_stream.TOOL_STATUS["propose_goal_steps"] == "Drafting steps…"
    assert reply_stream.SURFACE_STATUS["goal"] == "Reading your goal…"


# R3 ------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("size", [1, 2, 3, 7, 40])
def test_co12_r3_face_and_follow_up_tags_never_show_as_text(size):
    words, events = reply_stream.TagFilter(), []
    raw = ""
    for piece in _pieces(RAW, size):
        raw += piece
        events += words.feed(raw)
        shown = _shown(events)
        assert "[" not in shown and "face" not in shown and "follow" not in shown.lower(), shown
    assert _shown(events) == VISIBLE
    assert [event["face"] for event in events if event["type"] == "face"] == ["cheer"]
    assert events.index({"type": "face", "face": "cheer"}) < next(index for index, event in enumerate(events) if event["type"] in {"text", "delta"})


def test_co12_r3_a_reply_with_no_face_tag_still_shows_and_a_bracket_line_that_isnt_a_tag_is_released():
    words = reply_stream.TagFilter()
    events = words.feed("Try this:\n[1] Pick a")
    assert _shown(events) == "Try this:"
    events += words.feed("Try this:\n[1] Pick a place\nThen apply.")
    assert _shown(events) == "Try this:\n[1] Pick a place\nThen apply."


# R4 ------------------------------------------------------------------------------------------------------------


def test_co12_r4_a_broken_stream_still_delivers_the_whole_reply():
    seen: list = []
    broken = _openai_events(RAW, final=False)  # the stream ends without its final answer
    result, sink = asyncio.run(_respond(_openai(broken, _openai_whole(RAW), seen), broken))
    assert seen == [True, False]
    assert result.text == VISIBLE and result.emote == "cheer" and result.follow_ups == ("Show me an example", "Which places?")
    assert "Still thinking…" in [event["text"] for event in sink if event["type"] == "status"]


def test_co12_r4_a_provider_error_reads_as_it_does_today():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, json={"error": {"code": "rate_limit_exceeded"}}, headers={"retry-after": "7"})
    from src.services.hub_advisor import AdvisorProviderLimited

    provider = OpenAIResponsesProvider("sk-test", "gpt-test", client=httpx.AsyncClient(transport=httpx.MockTransport(handler)))
    with pytest.raises(AdvisorProviderLimited) as error:
        asyncio.run(_respond(provider, []))
    assert error.value.retry_after == 7


# R5 ------------------------------------------------------------------------------------------------------------


def test_co12_r5_the_finished_reply_is_the_same_as_today():
    streamed, _ = asyncio.run(_respond(_openai(_openai_events(RAW, "suggest_navigation"), _openai_whole(RAW, "suggest_navigation"), []), _openai_events(RAW, "suggest_navigation")))
    plain, _ = asyncio.run(_respond(_openai(None, _openai_whole(RAW, "suggest_navigation"), []), None))
    assert streamed == plain
    assert streamed.action_destinations == ("plans",) and streamed.follow_ups == ("Show me an example", "Which places?")


# The route -----------------------------------------------------------------------------------------------------


@pytest.fixture
def client(db, monkeypatch):
    calls: list = []
    _route(monkeypatch, db, calls)

    async def advice(*_args, **_kwargs):
        provider = _openai(_openai_events(RAW), _openai_whole(RAW), [])
        result = await provider.respond([AdvisorMessage(role="user", content="What next?")], "x" * 64)
        return with_reply_emote(result, bound_advisor_text)

    monkeypatch.setattr(hub_router, "ask_hub_advisor", advice)
    from src.services.coach import memory_after_reply

    async def remembered(*args, **_kwargs):
        after_reply.append(args)
    after_reply: list = []
    monkeypatch.setattr(memory_after_reply, "extract_and_save", remembered)
    app = FastAPI()
    app.add_middleware(GZipMiddleware, minimum_size=10)  # as in app.py; it must pass the stream through
    app.include_router(hub_router.router, prefix="/hub")
    app.include_router(hub_stream.router, prefix="/hub")
    current = {"id": LEARNER}
    app.dependency_overrides[get_db_session] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: hub_router.PublicUser(id=current["id"], user_uuid=f"user_{current['id']}", username="u", first_name="U", last_name="", email="u@example.org")

    def as_user(user_id: int) -> TestClient:
        current["id"] = user_id
        return TestClient(app)
    as_user.after_reply = after_reply
    return as_user


def _stream(client: TestClient, body: dict) -> list[dict]:
    response = client.post(f"/hub/advisor/stream?org_id={ORG}", json=body)
    assert response.status_code == 200 and response.headers["content-type"].startswith("application/x-ndjson")
    assert response.headers["x-accel-buffering"] == "no" and response.headers["content-encoding"] == "identity"
    return [json.loads(line) for line in response.text.splitlines() if line.strip()]


def test_co12_r1_r5_the_chat_route_streams_and_ends_with_the_same_reply_as_today(client):
    body = {"conversation_uuid": f"conversation_{LEARNER}", "messages": [{"role": "user", "content": "What next?"}], "surface": {"surface": "goals", "page_path": "/plans"}}
    events = _stream(client(LEARNER), body)
    assert events[0] == {"type": "status", "text": "Reading your goals…"}
    assert _shown(events) == VISIBLE and {"type": "face", "face": "cheer"} in events
    final = events[-1]
    assert final["type"] == "final"
    plain = client(LEARNER).post(f"/hub/advisor?org_id={ORG}", json=body).json()
    for key in ("answer", "emote", "follow_ups", "suggested_actions", "conversation_uuid", "assistant_message_uuid"):
        assert final["reply"][key] == plain[key], key
    assert len(client.after_reply) == 2  # memory after the reply still runs once the stream ends (C-10)


def test_co12_safety_another_learner_cant_stream_a_reply_into_my_chat(client, db, monkeypatch):
    from src.services import hub_conversations

    _message(db, LEARNER, "mine", "I work Saturdays", datetime(2026, 12, 1))
    conversation = db.exec(hub_conversations.select(hub_conversations.HubConversation).where(hub_conversations.HubConversation.user_id == LEARNER)).first()
    monkeypatch.setattr(hub_router, "advisor_history", hub_conversations.advisor_history)
    monkeypatch.setattr(hub_conversations, "require_org_membership", lambda *_args: None)  # both are members; the chat is mine
    body = {"conversation_uuid": conversation.conversation_uuid, "messages": [{"role": "user", "content": "What did they say?"}]}
    plain = client(OTHER).post(f"/hub/advisor?org_id={ORG}", json=body)
    events = _stream(client(OTHER), body)
    assert plain.status_code >= 400
    assert events[-1] == {"type": "error", "status": plain.status_code, "detail": plain.json()["detail"]}
    assert not [event for event in events if event["type"] in {"text", "delta", "final"}]
    assert "Saturdays" not in json.dumps(events)
