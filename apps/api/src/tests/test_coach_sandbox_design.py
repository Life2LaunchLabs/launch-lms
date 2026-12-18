"""DEV-381 (CO-10 follow-up): the Coach sandbox offers the learner's Coach activities, tools take instructions, faces
follow the agent being tried, and what Coach sees reads as lines.

Tests are named after the rules they prove. The safety rule: the Context picker's actions only run inside a sandbox,
for the platform admin who opened it, and only ever change the sandbox's private copy of the learner.
"""

import contextlib
from uuid import uuid4

from sqlmodel import Session, select

from src.db.coach import CoachAgentCreate, CoachAvatarSet, CoachPolicyUpdate
from src.db.goals import Goal, GoalStep
from src.db.life_plans import LifePlan
from src.db.users import User
from src.services.coach import agent_store, agents, avatars, emotes, policy, releases, sandbox, sandbox_places, sandbox_views
from src.services.demo.context import DemoContext, current_demo
from src.tests.test_coach_sandbox import _admin, _session, _visitor, box, client  # noqa: F401  (fixtures)
from src.tests.test_demo_cast import cast_db  # noqa: F401  (fixture)
from src.tests.test_user_tests_stories import db  # noqa: F401  (fixture)


def _step(db: Session, goal: Goal, title: str, config: dict, position: int) -> GoalStep:  # noqa: F811
    step = GoalStep(step_uuid=f"step_{uuid4()}", goal_id=goal.id, type="activity", title=title, config=config, position=position)
    db.add(step)
    db.commit()
    return step


def _maya_goal(db: Session) -> Goal:  # noqa: F811
    return db.exec(select(Goal).where(Goal.subject_user_id == 20)).one()


def test_DEV381_the_context_picker_always_offers_welcome_and_start_a_goal_then_the_learners_coach_activities(box):  # noqa: F811
    store, _, session = box
    goal = _maya_goal(store)
    _step(store, goal, "Welcome", {"builtin": "welcome"}, 0)
    _step(store, goal, "What are you into?", {"coach": True}, 1)
    _step(store, goal, "Interest quiz", {"builtin": "interest_quiz"}, 2)
    places = sandbox_views.scenario(session, None)["places"]
    pages = [place["title"] for place in places if place["kind"] == "page"]
    activities = [(place["title"], place.get("action")) for place in places if place["kind"] == "activity"]
    assert pages == ["Home", "Plans"]
    # Welcome is offered once, as its own action, even though Maya's plan has a Welcome step; a non-Coach activity is not.
    assert activities == [("Welcome", "welcome"), ("Start a goal", "start_goal"), ("What are you into?", None)]
    picked = next(place for place in places if place["title"] == "What are you into?")
    assert picked["path"].endswith(f"/plans/{goal.goal_uuid}/steps/{picked['key']}/activity") and picked["again"] == "Do it again"


def test_DEV381_a_learner_with_no_coach_activity_still_gets_welcome_and_start_a_goal(box):  # noqa: F811
    """FEED-788: no cast learner had a Coach activity, so the picker offered only pages."""
    store, _, _ = box
    leo = _session(store, sandbox.tag_for(agent_store.live_agent(store).agent_uuid, 1), pilot=21)
    activities = [place["key"] for place in sandbox_views.scenario(leo, None)["places"] if place["kind"] == "activity"]
    assert activities == ["welcome", "start_goal"]


def test_DEV381_play_again_starts_welcome_over_in_the_sandbox_copy(box, client):  # noqa: F811
    store, _, session = box
    maya = store.get(User, 20)
    maya.details = {"welcome": {"state": {"finished": True}}, "coach_tips": {"x": 1}}
    store.add(maya)
    store.add(LifePlan(plan_uuid="plan_maya", user_id=20, document={"phases": [{"id": "p1", "title": "Ninth grade"}], "keep": True}))
    store.commit()
    answer = client.post("/demo/sandbox/places/welcome", headers=_visitor(session, 1))
    assert answer.status_code == 200, answer.text
    assert answer.json()["path"] == "/orgs/launch/first-phase"
    store.refresh(maya)
    plan = store.exec(select(LifePlan).where(LifePlan.user_id == 20)).one()
    assert "welcome" not in maya.details and maya.details["coach_tips"] == {"x": 1}
    assert plan.document == {"phases": [], "keep": True}
    welcome = next(place for place in sandbox_views.scenario(session, None)["places"] if place["key"] == "welcome")
    assert welcome["done"] is False


def test_DEV381_start_a_goal_opens_a_new_draft_in_its_setup_chat(box, client, monkeypatch):  # noqa: F811
    store, _, session = box
    from src.services.goals import launch

    started = {}

    def start(_db, user, org_id=None, goal_uuid=None):
        started.update(user=user.id, org=org_id)
        return {"goal": {"goal_uuid": "goal_new", "title": "", "status": "draft"}}

    monkeypatch.setattr(launch, "start", start)
    answer = client.post("/demo/sandbox/places/start_goal", headers=_visitor(session, 1))
    assert answer.status_code == 200, answer.text
    assert answer.json()["path"] == "/orgs/launch/plans/goal_new/launch" and started == {"user": 20, "org": 1}


def test_DEV381_the_context_picker_actions_refuse_anyone_outside_the_sandbox(box, client):  # noqa: F811
    store, _, session = box
    plain = _session(store, "oct-fair")
    for headers in ({}, _visitor(plain, 1), _visitor(session, None), _visitor(session, 2)):
        for action in ("welcome", "start_goal"):
            assert client.post(f"/demo/sandbox/places/{action}", headers=headers).status_code in (401, 403)
    assert client.post("/demo/sandbox/places/delete_everything", headers=_visitor(session, 1)).status_code == 422


def test_DEV381_the_context_picker_changes_only_the_sandbox_copy(box, client, monkeypatch):  # noqa: F811
    store, _, session = box
    read_from = []
    monkeypatch.setattr(sandbox_views, "copy_session", lambda row: (read_from.append(row.namespace), contextlib.nullcontext(store))[1])
    client.post("/demo/sandbox/places/welcome", headers=_visitor(session, 1))
    assert read_from == [session.namespace]


def test_DEV381_what_coach_sees_and_knows_read_as_lines_not_json():
    lines = sandbox_places.fact_lines([{"stage": "1 of 3 · Find what fits", "next_steps": ["Ask two people", {"title": "Résumé"}], "empty": ""}])
    assert lines == [{"label": "Stage", "value": "1 of 3 · Find what fits"}, {"label": "Next steps", "value": "Ask two people · Résumé"}]
    knows = sandbox_places.knows_lines({"who": {"headline": "Sophomore", "strengths": ["Creative", "Patient"]},
                                        "doing": {"goals": [{"title": "Land a summer job", "progress": "1 of 8 steps", "next_steps": ["Make a resume"]}]}})
    assert knows == [{"label": "Who", "value": "Sophomore"}, {"label": "Strengths", "value": "Creative · Patient"},
                     {"label": "Goals", "value": "Land a summer job · 1 of 8 steps · next: Make a resume"}]


def test_DEV381_the_log_names_what_the_learner_said_before_each_reply(box):  # noqa: F811
    from src.db.hub import HubConversation, HubConversationMessage

    store, _, session = box
    chat = HubConversation(conversation_uuid=f"c_{uuid4()}", org_id=1, user_id=20, title="Goal page")
    store.add(chat)
    store.commit()
    store.add(HubConversationMessage(message_uuid="m1", conversation_id=chat.id, sequence=1, role="user", content="I've never had a job"))
    store.add(HubConversationMessage(message_uuid="m2", conversation_id=chat.id, sequence=2, role="assistant", content="That's normal", coach_trace={"tools": []}))
    store.commit()
    reply = sandbox_views.log(session)["replies"][0]
    assert reply["number"] == 1 and reply["asked"] == "I've never had a job" and reply["conversation_title"] == "Goal page"


# Tools take instructions --------------------------------------------------------------------------------------------


def test_DEV381_a_tools_instructions_stay_on_the_agent_and_reach_coach_while_the_tool_is_on(box):  # noqa: F811
    store, agent, _ = box
    admin = _admin(store)
    view = policy.update_policy(store, admin, CoachPolicyUpdate(tool_instructions={"plan_goals": "  Suggest at most 3 steps.  "}), agent)
    assert next(tool for tool in view["abilities"] if tool["key"] == "plan_goals")["instructions"] == "Suggest at most 3 steps."
    assert agents.agent_card(store, agent)["changed"] == ["tools"]
    assert "Edited the instructions for “Plan a goal with the learner”" in releases.changes(agent_store.current_version(store, agent).snapshot, policy.draft_snapshot(store, agent))
    runtime = policy.draft_runtime(store, agent)
    assert '<tool name="plan_goals">\nSuggest at most 3 steps.\n</tool>' in runtime.instructions()
    policy.update_policy(store, admin, CoachPolicyUpdate(abilities={"plan_goals": False}), agent)
    assert "<coach_tools>" not in policy.draft_runtime(store, agent).instructions()  # an Off tool's instructions never reach Coach
    policy.update_policy(store, admin, CoachPolicyUpdate(abilities={"plan_goals": True}, tool_instructions={"plan_goals": ""}), agent)
    assert "<coach_tools>" not in policy.draft_runtime(store, agent).instructions()


def test_DEV381_a_tool_coach_does_not_have_cannot_be_given_instructions(box):  # noqa: F811
    import pytest
    from fastapi import HTTPException

    store, agent, _ = box
    with pytest.raises(HTTPException) as error:
        policy.update_policy(store, _admin(store), CoachPolicyUpdate(tool_instructions={"delete_learner": "go"}), agent)
    assert error.value.status_code == 422


def test_DEV381_a_tools_instructions_reach_learners_only_once_the_live_agent_saves_a_version(box):  # noqa: F811
    store, agent, _ = box
    policy.update_policy(store, _admin(store), CoachPolicyUpdate(tool_instructions={"remember": "Only facts they say twice."}), agent)
    assert "Only facts they say twice." not in policy.runtime_from(store, policy.live_snapshot(store), True).instructions()
    releases.release(store, _admin(store), "Tools", agent)
    assert "Only facts they say twice." in policy.runtime_from(store, policy.live_snapshot(store), True).instructions()


def test_DEV381_face_rules_are_the_agents_own_and_default_where_left_empty(box):  # noqa: F811
    store, agent, _ = box
    view = policy.update_policy(store, _admin(store), CoachPolicyUpdate(face_rules={"talk": "Explaining something.", "idle": emotes.FACE_RULES["idle"]}), agent)
    assert view["face_rules"]["talk"] == "Explaining something." and view["face_rules"]["cheer"] == emotes.FACE_RULES["cheer"]
    assert agent_store.get_agent(store, agent.agent_uuid).settings["face_rules"] == {"talk": "Explaining something."}
    rules = emotes.emote_rules(policy.draft_runtime(store, agent).face_rules)
    assert "[face:talk] when: Explaining something." in rules and "[face:cheer] when: The learner did something" in rules
    assert agents.agent_card(store, agent)["changed"] == ["face"]


def test_DEV381_a_playbook_shows_changed_only_when_it_differs_from_the_agents_current_version(box):  # noqa: F811
    from src.db.coach import CoachPlaybookWrite

    store, agent, _ = box
    admin = _admin(store)
    made = policy.save_playbook(store, admin, CoachPlaybookWrite(title="Interviews", used_when="Job interviews"), None, agent)
    releases.release(store, admin, "Playbook", agent)
    books = {book["playbook_uuid"]: book for book in policy.policy_view(store, agent)["playbooks"]}
    assert books[made["playbook_uuid"]]["changed"] is False
    policy.save_playbook(store, admin, CoachPlaybookWrite(title="Interviews", used_when="Job interviews", always=True), made["playbook_uuid"], agent)
    books = {book["playbook_uuid"]: book for book in policy.policy_view(store, agent)["playbooks"]}
    assert books[made["playbook_uuid"]]["changed"] is True
    assert not any(book["changed"] for uuid, book in books.items() if uuid != made["playbook_uuid"])


# FEED-790: the face of the agent being tried -------------------------------------------------------------------------


def _face_set(db: Session, name: str) -> str:  # noqa: F811
    images = {f"{style}/{emote}": f"/content/{name}/{style}/{emote}.png" for style in ("dark", "light") for emote in avatars.REQUIRED_EMOTES}
    row = CoachAvatarSet(set_uuid=f"avatarset_{name}", name=name, images=images, created_by_user_id=1)
    db.add(row)
    db.commit()
    return row.set_uuid


def test_FEED790_the_sandbox_shows_the_face_of_the_agent_being_tried_before_it_reaches_learners(box):  # noqa: F811
    store, live, session = box
    trying = agent_store.get_agent(store, agents.create_agent(store, _admin(store), CoachAgentCreate(name="Copy", copy_from=live.agent_uuid))["agent_uuid"])
    face = _face_set(store, "calm")
    agent_store.save_settings(store, trying, 1, face=face)
    store.commit()
    sandbox.switch_agent(store, sandbox.Sandbox(session, live, store.get(User, 1)), trying.agent_uuid)
    assert avatars.active_set(store) is None  # learners still get the live agent's (default) face
    token = current_demo.set(DemoContext(session.id, session.namespace, session.visitor_id))
    try:
        assert avatars.active_set(store)["set_uuid"] == face
    finally:
        current_demo.reset(token)


def test_FEED790_a_learner_outside_the_sandbox_never_gets_an_unsaved_face(box):  # noqa: F811
    store, live, _ = box
    agent_store.save_settings(store, live, 1, face=_face_set(store, "bold"))
    store.commit()
    assert avatars.active_set(store) is None
