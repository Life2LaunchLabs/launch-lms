"""CO-10 (DEV-373): the Coach sandbox runs an agent in a demo session of a cast member.

Tests are named after the rules they prove. R12 is the safety rule: only platform admins open or use a
sandbox, and each call is checked again as the wrong person (an org admin, a learner, a demo visitor
outside a sandbox, a visitor whose credential names another admin, an admin who lost the role).
"""

import contextlib
import time
from datetime import datetime, timedelta
from uuid import uuid4

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from sqlmodel import Session

from src.core.events.database import get_db_session
from src.db.coach import CoachAgentCreate
from src.db.demo import DemoSession
from src.db.hub import HubConversation, HubConversationMessage
from src.db.user_organizations import UserOrganization
from src.db.users import PublicUser, User
from src.routers import coach_sandbox
from src.routers.demo import control_db
from src.security.auth import create_access_token
from src.security.rbac.constants import ADMIN_ROLE_ID
from src.services.coach import agent_store, agents, releases, reply_trace, sandbox, sandbox_views
from src.services.demo.context import DemoContext, current_demo
from src.tests.test_demo_cast import cast_db  # noqa: F401  (fixture)
from src.tests.test_user_tests_stories import db as db  # noqa: F401  (fixture)


def _admin(db: Session) -> PublicUser:  # noqa: F811
    return PublicUser(**db.get(User, 1).model_dump())


def _session(db: Session, tag: str | None, pilot: int = 20) -> DemoSession:  # noqa: F811
    row = DemoSession(id=str(uuid4()), checkpoint_id="cp", visitor_id="sandbox-1", pilot_user_id=pilot, namespace=f"demo_{uuid4().hex[:8]}",
                      expires_at=datetime.utcnow() + timedelta(hours=1), state="active", tag=tag)
    db.add(row)
    db.commit()
    return row


def _visitor(session: DemoSession, operator: int | None) -> dict:
    payload = {"sub": "maya@demo.example.com", "demo_session": session.id, "demo_user": session.pilot_user_id}
    if operator is not None:
        payload["demo_operator"] = operator
    return {"Authorization": f"Bearer {create_access_token(payload)}"}


def _signed_in(email: str) -> dict:
    return {"Authorization": f"Bearer {create_access_token({'sub': email})}"}


@pytest.fixture
def box(cast_db, monkeypatch):  # noqa: F811
    """A sandbox on the live agent, with the copy read from the test database."""
    agent = agent_store.live_agent(cast_db, create=True)
    releases.release(cast_db, _admin(cast_db), "First", agent)
    monkeypatch.setattr(sandbox_views, "copy_session", lambda session: contextlib.nullcontext(cast_db))
    return cast_db, agent, _session(cast_db, sandbox.tag_for(agent.agent_uuid, 1))


@pytest.fixture
def client(cast_db):  # noqa: F811
    app = FastAPI()
    app.include_router(coach_sandbox.router, prefix="/demo")
    app.dependency_overrides[control_db] = lambda: cast_db
    inner = coach_sandbox._coach_app()
    inner.dependency_overrides[get_db_session] = lambda: cast_db
    coach_sandbox._COACH_APP = inner
    with TestClient(app) as test_client:
        yield test_client
    coach_sandbox._COACH_APP = None


def test_CO10_R1_try_in_sandbox_opens_a_demo_session_of_a_cast_member_on_that_agent_with_no_setup(cast_db, monkeypatch, client):  # noqa: F811
    from src.services.demo import lifecycle

    agent = agent_store.live_agent(cast_db, create=True)
    asked = {}

    def admit(store, visitor, user_id, replacing, tag, pickable=True):
        asked.update(visitor=visitor, user_id=user_id, tag=tag, pickable=pickable)
        return _session(store, tag, user_id)

    monkeypatch.setattr(lifecycle, "admit", admit)
    answer = client.post("/demo/sandbox/start", json={"agent": agent.agent_uuid}, headers=_signed_in(cast_db.get(User, 1).email))
    assert answer.status_code == 202, answer.text
    # The first cast member who isn't the brand-new learner; never a real account, never the setup picker.
    assert asked == {"visitor": "sandbox-1", "user_id": 20, "tag": f"sandbox:{agent.agent_uuid}:1", "pickable": False}
    client.post("/demo/sandbox/start", json={"agent": agent.agent_uuid, "learner": "leo"}, headers=_signed_in(cast_db.get(User, 1).email))
    assert asked["user_id"] == 21


def test_CO10_R12_an_org_admin_who_is_not_a_platform_admin_cannot_open_a_sandbox(cast_db, client):  # noqa: F811
    org_admin = User(id=30, username="olive", first_name="Olive", last_name="Admin", email="olive@example.com", user_uuid="user_olive", creation_date="", update_date="")
    cast_db.add(org_admin)
    cast_db.add(UserOrganization(user_id=30, org_id=1, role_id=ADMIN_ROLE_ID, creation_date="", update_date=""))
    cast_db.commit()
    agent = agent_store.live_agent(cast_db, create=True)
    answer = client.post("/demo/sandbox/start", json={"agent": agent.agent_uuid}, headers=_signed_in("olive@example.com"))
    assert answer.status_code == 403
    assert client.post("/demo/sandbox/start", json={"agent": agent.agent_uuid}).status_code == 403


def test_CO10_R12_a_learner_or_a_visitor_outside_a_sandbox_cannot_use_any_sandbox_call(box, client):
    store, agent, _ = box
    plain = _session(store, "oct-fair")
    learner = _signed_in("maya@demo.example.com")
    for headers in (learner, _visitor(plain, None), _visitor(plain, 1)):
        assert client.get("/demo/sandbox", headers=headers).status_code == 403
        assert client.get("/demo/sandbox/log", headers=headers).status_code == 403
        assert client.post("/demo/sandbox/agent", json={"agent": agent.agent_uuid}, headers=headers).status_code == 403
        assert client.get("/demo/sandbox/coach/agents", headers=headers).status_code == 403
        assert client.post("/demo/admin/sandbox/done", json={}, headers=headers).status_code == 403


def test_CO10_R12_a_visitor_whose_credential_names_another_admin_is_refused(box, client):
    store, _, session = box
    assert client.get("/demo/sandbox", headers=_visitor(session, None)).status_code == 403
    assert client.get("/demo/sandbox", headers=_visitor(session, 2)).status_code == 403
    assert client.get("/demo/sandbox", headers=_visitor(session, 1)).status_code == 200


def test_CO10_R12_an_admin_who_stops_being_a_platform_admin_loses_the_open_sandbox(box, client):
    store, _, session = box
    admin = store.get(User, 1)
    admin.is_superadmin = False
    store.add(admin)
    store.commit()
    assert client.get("/demo/sandbox", headers=_visitor(session, 1)).status_code == 403
    assert client.get("/demo/sandbox/coach/agents", headers=_visitor(session, 1)).status_code == 403


def test_CO10_R12_an_ended_sandbox_answers_nothing(box, client):
    store, _, session = box
    session.ended_at = datetime.utcnow()
    store.add(session)
    store.commit()
    assert client.get("/demo/sandbox", headers=_visitor(session, 1)).status_code == 401


def test_CO10_R12_the_sandbox_reads_the_learner_only_from_its_own_copy(box, monkeypatch):
    store, _, session = box
    read_from = []
    monkeypatch.setattr(sandbox_views, "copy_session", lambda row: (read_from.append(row.namespace), contextlib.nullcontext(store))[1])
    sandbox_views.scenario(session, None)
    sandbox_views.log(session)
    sandbox_views.summary(session)
    assert read_from == [session.namespace] * 3


def test_CO10_R5_scenario_shows_what_coach_knows_capped_at_4000_characters_with_the_count(box, monkeypatch):
    store, _, session = box
    monkeypatch.setattr("src.services.coach.learner.learner_context", lambda *_: {"who": {"headline": "x" * 5000}})
    learner = sandbox_views.scenario(session, None)["learner"]
    assert learner["first_name"] == "Maya" and len(learner["knows"]) == 4000 and learner["knows_chars"] > 4000
    view = sandbox_views.scenario(session, None)
    assert view["context"]["status"] == "not_set_up" and [place["title"] for place in view["places"][:2]] == ["Home", "Plans"]


def test_CO10_R6_agent_settings_in_the_sidebar_go_through_platform_coach_as_the_sandbox_admin(box, client):
    _, agent, session = box
    answer = client.get("/demo/sandbox/coach/agents", headers=_visitor(session, 1))
    assert answer.status_code == 200, answer.text
    assert agent.agent_uuid in [card["agent_uuid"] for card in answer.json()["agents"]]
    policy = client.get(f"/demo/sandbox/coach?agent={agent.agent_uuid}", headers=_visitor(session, 1))
    assert policy.status_code == 200, policy.text
    assert policy.json()["agent"]["agent_uuid"] == agent.agent_uuid


def test_CO10_R9_switching_agent_sends_the_next_message_to_the_new_agent(box, client):
    store, agent, session = box
    other = agents.create_agent(store, _admin(store), CoachAgentCreate(name="Gentle"))
    answer = client.post("/demo/sandbox/agent", json={"agent": other["agent_uuid"]}, headers=_visitor(session, 1))
    assert answer.status_code == 200 and answer.json()["agent"]["agent_uuid"] == other["agent_uuid"]
    token = current_demo.set(DemoContext(session.id, session.namespace, session.visitor_id))
    try:
        assert sandbox.runtime_agent(store).agent_uuid == other["agent_uuid"]
    finally:
        current_demo.reset(token)
    assert sandbox.runtime_agent(store) is None  # outside a sandbox Coach runs as usual


def test_CO10_R7_R8_each_reply_records_its_tools_face_and_time(box):
    store, _, _ = box
    trace = {"playbooks": [{"title": "Be brief", "score": 0.81}], "searches": [{"query": "internships", "results": [{"title": "Jobs"}]}], "started": time.time() - 1.2}
    stored = reply_trace.finished(store, trace, [{"label": "Open Plans", "destination": "/plans"}], "cheer")
    assert [tool["name"] for tool in stored["tools"]] == ["search_playbooks", "open_page"]
    assert stored["tools"][0]["call"] == {"query": "internships"} and stored["tools"][1]["result"] == {"destination": "/plans"}
    assert stored["face"]["emote"] == "cheer" and stored["face"]["why"]
    assert stored["ms"] >= 1000 and "started" not in stored and stored["playbooks"][0]["score"] == 0.81
    assert "agent" not in stored  # only a sandbox reply names its agent


def _reply(db: Session, trace: dict, tokens: tuple[int, int]) -> None:  # noqa: F811
    conversation = HubConversation(conversation_uuid=f"c_{uuid4()}", org_id=1, user_id=20, title="Chat")
    db.add(conversation)
    db.commit()
    db.add(HubConversationMessage(message_uuid=f"m_{uuid4()}", conversation_id=conversation.id, sequence=1, role="assistant", content="Hi",
                                  model="claude-sonnet-5-5", input_tokens=tokens[0], output_tokens=tokens[1], coach_trace=trace))
    db.commit()


def test_CO10_R10_session_shows_messages_tokens_cost_agents_and_tool_calls(box, client):
    store, agent, session = box
    named = {"agent_uuid": agent.agent_uuid, "name": agent.name, "version": 1}
    _reply(store, {"agent": named, "tools": [{"name": "open_page"}]}, (1000, 200))
    _reply(store, {"agent": named, "tools": [{"name": "open_page"}, {"name": "search_playbooks"}]}, (2000, 300))
    view = client.get("/demo/sandbox/session", headers=_visitor(session, 1)).json()
    assert view["messages"] == 2 and view["input_tokens"] == 3000 and view["output_tokens"] == 500 and view["cost"] > 0
    assert view["agents"] == [{**named, "replies": 2}]
    assert view["tools"] == [{"name": "open_page", "count": 2}, {"name": "search_playbooks", "count": 1}]
    log = client.get("/demo/sandbox/log", headers=_visitor(session, 1)).json()["replies"]
    assert [reply["number"] for reply in log] == [1, 2] and log[1]["agent"] == named


def test_CO10_R11_done_saves_or_discards_each_agents_changes_and_returns_the_admin(box, client):
    store, agent, session = box
    other = agent_store.get_agent(store, agents.create_agent(store, _admin(store), CoachAgentCreate(name="Gentle"))["agent_uuid"])
    releases.release(store, _admin(store), "First", other)
    agent_store.save_settings(store, agent, 1, face="set_calm")
    agent_store.save_settings(store, other, 1, face="set_calm")
    store.commit()
    unsaved = client.get("/demo/sandbox/done", headers=_visitor(session, 1)).json()["agents"]
    assert {card["agent_uuid"] for card in unsaved} == {agent.agent_uuid, other.agent_uuid}
    answer = client.post("/demo/admin/sandbox/done", headers=_visitor(session, 1),
                         json={"choices": {agent.agent_uuid: "save", other.agent_uuid: "discard"}})
    assert answer.status_code == 200, answer.text
    assert answer.json()["agent"] == agent.agent_uuid and answer.json()["tokens"]["access_token"]
    assert agent_store.current_version(store, agent).number == 2
    assert agents.agent_card(store, other)["changed"] == [] and agent_store.current_version(store, other).number == 1
    store.refresh(session)
    assert session.ended_at is not None


def test_CO10_R11_the_sandbox_tag_never_leaves_the_sandbox_pickable_by_demo_visitors():
    assert sandbox.is_sandbox_tag("sandbox:coach_agent_x:4") and sandbox.operator_of("sandbox:coach_agent_x:4") == 4
    assert not sandbox.is_sandbox_tag("oct-fair") and not sandbox.is_sandbox_tag("sandbox:nobody")
    with pytest.raises(HTTPException):
        sandbox._platform_admin(None, None)  # type: ignore[arg-type]


def _allowance(store: Session, tokens: int) -> None:
    from src.services.demo.configuration import configuration

    config = configuration(store, lock=True)
    config.ai_tokens_per_visitor = tokens
    config.ai_tokens_per_day = tokens
    store.add(config)
    store.commit()


def _reserve_as(engine, session: DemoSession, tokens: int, times: int) -> None:
    from src.services.demo.budgets import reserve

    token = current_demo.set(DemoContext(session.id, session.namespace, session.visitor_id))
    try:
        for _ in range(times):
            reserve(engine, tokens)
    finally:
        current_demo.reset(token)


def test_CO10_R9_the_sandbox_is_not_stopped_by_the_public_demo_ai_allowance(box):
    """R9 needs replies from more than one agent; the visitor allowance stopped it after 4 (UT-87)."""
    store, _agent, session = box
    _allowance(store, 2000)
    _reserve_as(store.get_bind(), session, 1500, 8)  # 12,000 tokens, six times the visitor and daily allowance


def test_CO10_R9_a_public_demo_visitor_is_still_held_to_the_ai_allowance(box):
    store, _agent, _session_row = box
    _allowance(store, 2000)
    visitor = _session(store, None)
    visitor.visitor_id = "public-visitor"
    store.add(visitor)
    store.commit()
    with pytest.raises(HTTPException) as error:
        _reserve_as(store.get_bind(), visitor, 1500, 2)
    assert error.value.status_code == 429


def test_CO10_R9_the_sandbox_keeps_the_per_minute_request_limit(box):
    store, _agent, session = box
    with pytest.raises(HTTPException) as error:
        _reserve_as(store.get_bind(), session, 10, 61)
    assert error.value.status_code == 429
