"""C-10 (DEV-377): Coach memory extraction runs after the reply is sent.

Tests are named after the rule they prove. The memory-changes read is learner-private, so it is also
tried as the wrong person.
"""

import asyncio
from datetime import datetime
from types import SimpleNamespace

import pytest
from fastapi import BackgroundTasks, HTTPException, Request

from src.routers import hub as hub_router
from src.services.coach import memory_after_reply
from src.services.coach.policy import CoachRuntime
from src.services.hub_advisor import AdvisorResult
from src.tests import test_coach_memory as base
from src.tests.test_coach_memory import LEARNER, ORG, OTHER, _facts, _message

db = base.db  # the shared fixture


@pytest.fixture
def cache(monkeypatch):
    """Redis stand-in: what the extraction keeps for the chat to read."""
    kept: dict = {}
    monkeypatch.setattr(memory_after_reply, "_store", lambda uuid, user_id, value: kept.__setitem__(uuid, (user_id, value)))
    monkeypatch.setattr(memory_after_reply, "_load", lambda uuid, user_id: kept[uuid][1] if uuid in kept and kept[uuid][0] == user_id else None)
    return kept


def _request() -> Request:
    return Request({"type": "http", "headers": [], "client": ("127.0.0.1", 1234)})


def _route(monkeypatch, db, extraction_calls: list):
    monkeypatch.setattr(hub_router, "coach_runtime", lambda *_args: CoachRuntime(True, {}, {}))

    async def resources(*_args, **_kwargs):
        return []

    async def advice(*_args, **_kwargs):
        assert extraction_calls == [], "the reply was written after extraction ran"
        return AdvisorResult("Got it.", "fake")

    def persist(db_session, **kwargs):
        now = datetime.utcnow()
        return {"conversation_uuid": f"conversation_{LEARNER}", "title": "Chat", "user_message_uuid": "m_user",
                "assistant_message_uuid": "m_coach", "user_message_created_at": now, "assistant_message_created_at": now}

    for name, value in {
        "list_resources": resources, "advisor_history": lambda *_args: [], "page_context": lambda *_args: {"receipt": None},
        "active_edit_run": lambda *_args: None, "latest_edit_run": lambda *_args: None, "session_target": lambda *_args: None,
        "select_memories": lambda *_args: [], "advisor_resources_for_request": lambda *_args: [], "ask_hub_advisor": advice,
        "build_navigation_actions": lambda *_args: [], "record_advice": persist, "record_used_memories": lambda *_args: None,
        "record_questions": lambda *_args, **_kw: [], "record_goal_draft": lambda *_args, **_kw: None,
        "propose_on_page_goal": lambda *_args, **_kw: ([], None), "on_page_goal": lambda *_args: None,
        "drafting": lambda *_args: None,
    }.items():
        monkeypatch.setattr(hub_router, name, value)

    async def extract(user_content, *_args, **_kwargs):
        extraction_calls.append(user_content)
        return [{"action": "create", "category": "background", "content": "I work weekends as a cashier at Pizza Palace.", "explicit": True}], "explicit"

    monkeypatch.setattr("src.services.hub_advisor.extract_hub_memory_candidates", extract)
    monkeypatch.setattr(memory_after_reply, "_session_like", lambda _request: db)
    monkeypatch.setattr(db, "close", lambda: None)  # the fixture's session outlives the background task


def _ask(db, content: str, tasks: BackgroundTasks):
    return asyncio.run(hub_router.create_hub_advice(
        _request(), ORG,
        hub_router.HubAdvisorRequest(conversation_uuid=f"conversation_{LEARNER}", messages=[hub_router.HubAdvisorMessage(role="user", content=content)]),
        tasks, SimpleNamespace(id=LEARNER), db,
    ))


def test_C10_the_reply_returns_without_waiting_for_memory_extraction(db, cache, monkeypatch):
    calls: list = []
    _route(monkeypatch, db, calls)
    _message(db, LEARNER, "m_user", "Please remember this: I work weekends as a cashier at Pizza Palace.", datetime.utcnow())
    tasks = BackgroundTasks()
    response = _ask(db, "Please remember this: I work weekends as a cashier at Pizza Palace.", tasks)
    assert calls == [] and response.memory_pending is True and response.memory_changes == []
    assert memory_after_reply.changes_for(db, ORG, LEARNER, "m_user") == {"pending": True, "memory_changes": []}
    asyncio.run(tasks())  # what Starlette runs once the response has been sent
    assert len(calls) == 1


def test_C10_memories_are_still_saved_after_the_reply_and_remember_this_still_drops_its_lead_in(db, cache, monkeypatch):
    calls: list = []
    _route(monkeypatch, db, calls)
    _message(db, LEARNER, "m_user", "Please remember this: I work weekends as a cashier at Pizza Palace.", datetime.utcnow())
    tasks = BackgroundTasks()
    _ask(db, "Please remember this: I work weekends as a cashier at Pizza Palace.", tasks)
    asyncio.run(tasks())
    assert _facts(db, LEARNER) == ["I work weekends as a cashier at Pizza Palace."]
    later = memory_after_reply.changes_for(db, ORG, LEARNER, "m_user")
    assert later["pending"] is False
    assert [item["content"] for item in later["memory_changes"]] == ["I work weekends as a cashier at Pizza Palace."]


def test_C10_with_memory_off_nothing_is_queued(db, cache, monkeypatch):
    calls: list = []
    _route(monkeypatch, db, calls)
    monkeypatch.setattr(memory_after_reply, "memory_settings", lambda *_args: {"enabled": False})
    _message(db, LEARNER, "m_user", "remember that I like trains", datetime.utcnow())
    tasks = BackgroundTasks()
    assert _ask(db, "remember that I like trains", tasks).memory_pending is False
    assert tasks.tasks == []


def test_C10_without_the_cache_the_saved_memories_come_from_the_message_receipts(db, cache, monkeypatch):
    calls: list = []
    _route(monkeypatch, db, calls)
    _message(db, LEARNER, "m_user", "Please remember this: I work weekends as a cashier at Pizza Palace.", datetime.utcnow())
    tasks = BackgroundTasks()
    _ask(db, "Please remember this: I work weekends as a cashier at Pizza Palace.", tasks)
    asyncio.run(tasks())
    cache.clear()  # Redis restarted or was never there
    assert [item["content"] for item in memory_after_reply.changes_for(db, ORG, LEARNER, "m_user")["memory_changes"]] == [
        "I work weekends as a cashier at Pizza Palace."]


def test_C10_another_learner_cant_read_what_coach_saved_from_my_message(db, cache, monkeypatch):
    calls: list = []
    _route(monkeypatch, db, calls)
    _message(db, LEARNER, "m_user", "Please remember this: I work weekends as a cashier at Pizza Palace.", datetime.utcnow())
    _message(db, OTHER, "m_other", "hello", datetime.utcnow())
    tasks = BackgroundTasks()
    _ask(db, "Please remember this: I work weekends as a cashier at Pizza Palace.", tasks)
    asyncio.run(tasks())
    with pytest.raises(HTTPException) as refused:
        memory_after_reply.changes_for(db, ORG, OTHER, "m_user")
    assert refused.value.status_code == 404
    assert memory_after_reply._load("m_user", OTHER) is None  # the kept copy is the learner's alone too


def test_C10_what_was_saved_is_kept_for_the_chat_even_with_dates_in_it(monkeypatch):
    class FakeRedis:
        def __init__(self):
            self.values = {}

        def set(self, key, value, ex=None):
            self.values[key] = value

        def get(self, key):
            return self.values.get(key)

    fake = FakeRedis()
    monkeypatch.setattr(memory_after_reply, "_redis", lambda: fake)
    change = {"memory_uuid": "m1", "content": "Works weekends", "created_at": datetime(2026, 12, 17, 1, 0), "relationship": "created"}
    memory_after_reply._store("m_user", LEARNER, [change])
    kept = memory_after_reply._load("m_user", LEARNER)
    assert kept[0]["content"] == "Works weekends" and kept[0]["created_at"].startswith("2026-12-17T01:00")
    assert memory_after_reply._load("m_user", OTHER) is None
