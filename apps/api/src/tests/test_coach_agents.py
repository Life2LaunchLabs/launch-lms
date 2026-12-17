"""CO-9 (DEV-372): Coach is a set of agents, each with its own model, playbooks, face, tools and versions.

Tests are named after the rules they prove. R9 is the safety rule: every agent endpoint, tried as an org admin
and as a learner, is refused.
"""

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine, select

from src.core.events.database import get_db_session
from src.db.coach import (
    CoachAgent, CoachAgentCreate, CoachAvatarSet, CoachEmbedding, CoachKeyCreate, CoachPlaybook, CoachPlaybookWrite, CoachPolicy,
    CoachPolicyUpdate, CoachProviderKey, CoachRelease, CoachRoutineWrite, CoachTest, CoachTestRun, CoachTierUpdate,
)
from src.db.users import PublicUser, User
from src.services.coach import agent_store, agents, avatars, keys, policy, releases

ADMIN, ORG_ADMIN = 7, 8
FACE = {emote: f"/content/orgs/org_1/coach_avatars/{emote}.png" for emote in avatars.REQUIRED_EMOTES}


@pytest.fixture
def db():
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    SQLModel.metadata.create_all(engine, tables=[
        User.__table__, CoachRelease.__table__, CoachAgent.__table__, CoachPolicy.__table__, CoachProviderKey.__table__, CoachPlaybook.__table__,
        CoachEmbedding.__table__, CoachTest.__table__, CoachTestRun.__table__, CoachAvatarSet.__table__,
    ])
    with Session(engine) as session:
        session.add(User(id=ADMIN, user_uuid="user_7", username="admin", email="admin@example.com", first_name="Pat", last_name="Admin", is_superadmin=True))
        session.add(User(id=ORG_ADMIN, user_uuid="user_8", username="org", email="org@example.com", first_name="Ola", last_name="Org"))
        session.commit()
        policy.seed_defaults(session)
        yield session


def _admin(user_id: int = ADMIN) -> PublicUser:
    return PublicUser(id=user_id, user_uuid=f"user_{user_id}", username="u", email=f"u{user_id}@example.com", first_name="U", last_name="A", is_superadmin=user_id == ADMIN)


def _copy(db, name="Coach v2", source=None) -> str:
    source = source or agent_store.live_agent(db).agent_uuid
    return agents.create_agent(db, _admin(), CoachAgentCreate(name=name, copy_from=source))["agent_uuid"]


def test_CO9_R1_exactly_one_agent_is_live_and_learners_only_get_it(db):
    other = _copy(db)
    agent = agent_store.get_agent(db, other)
    policy.save_playbook(db, _admin(), CoachPlaybookWrite(title="Only in testing", used_when="", body="Secret testing text.", always=True), agent=agent)
    releases.release(db, _admin(), agent=agent)
    assert [card["status"] for card in agents.list_agents(db)["agents"]] == ["live", "testing"]
    assert "Secret testing text." not in policy.runtime(db).knowledge()
    agents.make_live(db, _admin(), other)
    assert [card["name"] for card in agents.list_agents(db)["agents"] if card["live"]] == ["Coach v2"]
    assert db.exec(select(CoachAgent).where(CoachAgent.live == True)).all() == [agent]  # noqa: E712
    assert "Secret testing text." in policy.runtime(db).knowledge()


def test_CO9_R2_an_old_version_with_chat_routines_runs_and_compares_the_same_after_the_move():
    old = {"abilities": {}, "tiers": {}, "matching": None, "playbooks": [],
           "routines": {"learner_message": {"instructions": "Keep replies short.", "tier": "deep"}, "goal_finished": {"instructions": "Plain words."}}}
    moved = agent_store.normalized(old)
    assert moved["playbooks"] == [{"playbook_uuid": "coach_playbook_moment_learner_message", "title": "Every chat reply", "used_when": "", "body": "Keep replies short.",
                                   "always": False, "enabled": True, "moment": "learner_message"}]
    assert moved["routines"]["learner_message"] == {"instructions": "", "tier": "deep"}  # the reply still runs on its tier
    assert releases.changes(old, moved) == []
    assert agent_store.normalized(moved) == moved


def test_CO9_R2_playbooks_and_versions_from_before_agents_belong_to_the_first_live_agent():
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    SQLModel.metadata.create_all(engine, tables=[User.__table__, CoachRelease.__table__, CoachAgent.__table__, CoachPlaybook.__table__])
    with Session(engine) as db:
        db.add(CoachPlaybook(playbook_uuid="p_old", title="Old", body="x"))
        db.add(CoachRelease(release_uuid="r_old", number=1, snapshot={}))
        db.commit()
        assert agent_store.live_agent(db).id is None  # reading makes nothing
        agent = agent_store.live_agent(db, create=True)
        assert {row.agent_id for row in db.exec(select(CoachPlaybook)).all()} == {agent.id}
        assert {row.agent_id for row in db.exec(select(CoachRelease)).all()} == {agent.id}


def test_CO9_R4_cards_show_the_live_agent_first_with_its_counts_model_and_version(db):
    key = keys.create_key(db, _admin(), CoachKeyCreate(provider="openai", label="Main", api_key="sk-test-secret-1234567890"))["key_uuid"]
    policy.update_policy(db, _admin(), CoachPolicyUpdate(tiers={"standard": CoachTierUpdate(key_uuid=key, model="gpt-x")}, abilities={"remember": False}))
    releases.release(db, _admin())
    _copy(db, "Draft one")
    agents.create_agent(db, _admin(), CoachAgentCreate(name="Blank one"))
    cards = agents.list_agents(db)["agents"]
    assert [(card["name"], card["status"], card["version"]) for card in cards] == [("Coach", "live", 2), ("Draft one", "draft", None), ("Blank one", "draft", None)]
    live = cards[0]
    assert (live["model"], live["playbook_count"], live["always_count"], live["tool_count"], live["tool_total"]) == ("gpt-x", 2, 2, len(policy.ABILITY_KEYS) - 1, len(policy.ABILITY_KEYS))
    assert cards[1]["copied_from"] == "Coach" and cards[1]["model"] == "gpt-x" and cards[2]["model"] == "No model yet"


def test_CO9_R5_the_agent_page_marks_each_section_with_unsaved_changes(db):
    live = agent_store.live_agent(db)
    assert agents.agent_view(db, live.agent_uuid)["changed"] == []
    policy.update_policy(db, _admin(), CoachPolicyUpdate(abilities={"plan_goals": False}), live)
    db.add(CoachAvatarSet(set_uuid="avatarset_x", name="Winter", images=FACE))
    db.commit()
    avatars.set_active(db, "avatarset_x", True, live.agent_uuid)
    view = agents.agent_view(db, live.agent_uuid)
    assert view["changed"] == ["face", "tools"] and view["face_name"] == "Winter"
    assert view["versions"]["draft_changes"] == ["Turned off “Plan a goal with the learner”", "Changed the face"]
    assert view["tests"] == {"count": 0, "last_run": None}


def test_CO9_R6_a_new_agent_starts_as_a_copy_or_blank(db):
    live = agent_store.live_agent(db)
    policy.save_playbook(db, _admin(), CoachPlaybookWrite(title="Careers", used_when="switching careers", body="Ask what they'd keep."), agent=live)
    copy = agent_store.get_agent(db, _copy(db))
    blank = agent_store.get_agent(db, agents.create_agent(db, _admin(), CoachAgentCreate(name="Fresh"))["agent_uuid"])
    copied = policy.draft_snapshot(db, copy)["playbooks"]
    assert [book["title"] for book in copied] == ["Method", "Safety", "Careers"]
    assert not {book["playbook_uuid"] for book in copied} & {book["playbook_uuid"] for book in policy.draft_snapshot(db, live)["playbooks"]}
    assert [book["title"] for book in policy.draft_snapshot(db, blank)["playbooks"]] == ["Method", "Safety"]
    assert copy.current_version_id is None and agents.status(copy) == "draft"
    assert agents.create_agent(db, _admin(), CoachAgentCreate(name="Coach v2"))["name"] == "Coach v2 2"  # names stay unique


def test_CO9_R7_changes_stay_unsaved_until_save_as_version_and_reach_learners_only_through_make_live(db):
    other = agent_store.get_agent(db, _copy(db))
    policy.update_policy(db, _admin(), CoachPolicyUpdate(routines={"goal_check_in": CoachRoutineWrite(instructions="Be blunt.", tier="deep")}), other)
    assert policy.draft_runtime(db, other).tier_for("goal_check_in") == "deep"
    assert policy.runtime(db).tier_for("goal_check_in") == "standard"
    with pytest.raises(HTTPException, match="Save a version"):
        agents.make_live(db, _admin(), other.agent_uuid)
    first = releases.release(db, _admin(), note="Blunt", agent=other)
    assert first.number == 1 and policy.runtime(db).tier_for("goal_check_in") == "standard"  # saved, still not live
    policy.update_policy(db, _admin(), CoachPolicyUpdate(routines={"goal_check_in": CoachRoutineWrite(instructions="Gentle.", tier="fast")}), other)
    releases.release(db, _admin(), agent=other)
    releases.roll_back(db, _admin(), first.release_uuid, other)
    agents.make_live(db, _admin(), other.agent_uuid)
    assert policy.runtime(db).tier_for("goal_check_in") == "deep"  # learners get the current version, not the unsaved changes
    releases.discard_draft(db, _admin(), other)
    assert policy.draft_runtime(db, other).tier_for("goal_check_in") == "deep"


def test_CO9_R7_another_agents_playbook_or_version_is_not_found_from_this_agent(db):
    live = agent_store.live_agent(db)
    other = agent_store.get_agent(db, _copy(db))
    book = policy.draft_snapshot(db, live)["playbooks"][0]["playbook_uuid"]
    with pytest.raises(HTTPException) as missing:
        policy.save_playbook(db, _admin(), CoachPlaybookWrite(title="Hijack", body="x"), book, other)
    assert missing.value.status_code == 404
    version = releases.releases_view(db, live)["releases"][0]["release_uuid"]
    with pytest.raises(HTTPException) as missing:
        releases.roll_back(db, _admin(), version, other)
    assert missing.value.status_code == 404


def test_CO9_R8_chat_jobs_are_playbooks_added_exactly_at_their_moment(db):
    agent = agent_store.live_agent(db)
    db.add(CoachPlaybook(playbook_uuid="p_plan", title="Planning a goal with the learner", body="Offer three stages.", moment="planning_session", agent_id=agent.id, position=9))
    db.commit()
    runtime = policy.draft_runtime(db, agent)
    assert "Offer three stages." in runtime.instructions("learner_message", "planning_session", query="Offer three stages.")
    assert "Offer three stages." not in runtime.instructions("learner_message", query="Offer three stages.")
    assert all(item["title"] != "Planning a goal with the learner" for item in runtime.search_playbooks("Offer three stages."))


def test_CO9_the_live_agent_cant_be_deleted_and_a_key_in_use_by_any_agent_stays(db):
    live = agent_store.live_agent(db)
    with pytest.raises(HTTPException, match="can't be deleted"):
        agents.delete_agent(db, live.agent_uuid)
    other = _copy(db)
    key = keys.create_key(db, _admin(), CoachKeyCreate(provider="openai", label="Main", api_key="sk-test-secret-1234567890"))["key_uuid"]
    policy.update_policy(db, _admin(), CoachPolicyUpdate(tiers={"standard": CoachTierUpdate(key_uuid=key, model="gpt-x")}), agent_store.get_agent(db, other))
    with pytest.raises(HTTPException, match="Coach v2's Standard uses this key"):
        keys.delete_key(db, key)
    agents.delete_agent(db, other)
    assert [card["name"] for card in agents.list_agents(db)["agents"]] == ["Coach"]


AGENT_CALLS = [
    ("get", "/superadmin/coach/agents", None), ("post", "/superadmin/coach/agents", {"name": "Mine"}),
    ("get", "/superadmin/coach/agents/{agent}", None), ("patch", "/superadmin/coach/agents/{agent}", {"name": "Renamed"}),
    ("post", "/superadmin/coach/agents/{agent}/make-live", None), ("delete", "/superadmin/coach/agents/{agent}", None),
    ("get", "/superadmin/coach?agent={agent}", None), ("put", "/superadmin/coach?agent={agent}", {"abilities": {"remember": False}}),
    ("post", "/superadmin/coach/playbooks?agent={agent}", {"title": "Mine", "body": "x"}),
    ("put", "/superadmin/coach/playbooks/order?agent={agent}", {"uuids": []}),
    ("get", "/superadmin/coach/releases?agent={agent}", None), ("post", "/superadmin/coach/releases?agent={agent}", {"note": ""}),
    ("post", "/superadmin/coach/releases/discard-draft?agent={agent}", None),
    ("get", "/superadmin/coach/tests?agent={agent}", None), ("post", "/superadmin/coach/tests/runs?agent={agent}", None),
    ("get", "/superadmin/coach/avatar-sets?agent={agent}", None), ("post", "/superadmin/coach/avatar-sets/avatarset_x/turn-on?agent={agent}", None),
]


def _client(db: Session, user: PublicUser) -> TestClient:
    from src.routers import coach_admin
    from src.security.superadmin import _get_current_user_lazy

    app = FastAPI()
    app.include_router(coach_admin.router, prefix="/superadmin/coach")
    app.dependency_overrides[get_db_session] = lambda: db
    app.dependency_overrides[_get_current_user_lazy] = lambda: user
    return TestClient(app)


@pytest.mark.parametrize("method,path,body", AGENT_CALLS)
def test_CO9_R9_only_platform_admins_reach_any_agent_endpoint(db, method, path, body):
    agent = _copy(db)
    before = (len(agents.list_agents(db)["agents"]), agent_store.get_agent(db, agent).settings)
    for user in (_admin(ORG_ADMIN), PublicUser(id=9, user_uuid="user_9", username="learner", email="l@example.com", first_name="L", last_name="L", is_superadmin=False)):
        with _client(db, user) as client:
            response = client.request(method.upper(), path.format(agent=agent), json=body)
        assert response.status_code == 403, (path, response.status_code)
    db.expire_all()
    assert (len(agents.list_agents(db)["agents"]), agent_store.get_agent(db, agent).settings) == before


def test_CO9_R9_a_platform_admin_reads_and_changes_agents(db):
    agent = _copy(db)
    with _client(db, _admin()) as client:
        assert [card["name"] for card in client.get("/superadmin/coach/agents").json()["agents"]] == ["Coach", "Coach v2"]
        assert client.get(f"/superadmin/coach/agents/{agent}").json()["status"] == "draft"
        assert client.put(f"/superadmin/coach?agent={agent}", json={"abilities": {"remember": False}}).json()["agent"]["changed"] == ["model", "playbooks", "face", "tools"]
        assert client.get("/superadmin/coach/agents/nope").status_code == 404
