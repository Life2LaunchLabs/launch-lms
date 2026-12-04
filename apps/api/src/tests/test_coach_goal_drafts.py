"""CO-5 (DEV-305): making a goal with Coach in chat.

Tests are named after the rules they prove. CH-62 is a safety rule (nothing is made until the learner adds it), so its
API tests try the forbidden thing: making a goal without the learner's Add, and adding, dropping or undoing someone
else's draft as the wrong person.
"""

import json
from datetime import datetime

import httpx

import pytest
from fastapi import HTTPException
from sqlmodel import select

from src.db.goals import Goal, GoalStage, GoalStep
from src.db.hub import (
    HubConversation, HubConversationContext, HubConversationMessage, HubConversationMessageMemory, HubConversationMessageResource, HubConversationResource, HubGoalDraft, HubQuestion,
)
from src.db.life_plans import LifePlan
from src.services.coach import goal_drafts
from src.services.coach.goal_drafts import (
    ASKING, DRAFT_GOAL_TOOL, DRAFTING, DUE, GOAL_QUESTION_TOOL, MAX_QUESTIONS, drafting, parse_goal_draft_call, record_goal_draft,
)
from src.services.goals.coach_tools import goal_edit_tools, parse_goal_tool_call
from src.services.hub_advisor_fixture import _car_goal
from src.services.hub_conversations import conversation_detail
from src.tests.test_goals import LEARNER, OTHER, _session, _user

ORG = 1


def _chat(db, user_id=LEARNER):
    for model in (HubConversation, HubConversationMessage, HubConversationMessageResource, HubConversationResource, HubConversationMessageMemory, HubConversationContext, HubQuestion, HubGoalDraft, LifePlan):
        model.__table__.create(db.get_bind(), checkfirst=True)
    conversation = db.exec(select(HubConversation).where(HubConversation.user_id == user_id)).first()
    if conversation is None:
        conversation = HubConversation(conversation_uuid=f"conversation_{user_id}", org_id=ORG, user_id=user_id, title="Chat")
        db.add(conversation)
        db.commit()
    return conversation


def _reply(db, operation, user_id=LEARNER):
    """Coach replies once in the learner's chat with one tool call; returns what was kept."""
    conversation = _chat(db, user_id)
    count = len(db.exec(select(HubConversationMessage).where(HubConversationMessage.conversation_id == conversation.id)).all())
    uuid = f"message_{user_id}_{count}"
    db.add(HubConversationMessage(message_uuid=uuid, conversation_id=int(conversation.id), sequence=count + 1, role="assistant", content="…", created_at=datetime.utcnow()))
    db.commit()
    return record_goal_draft(db, org_id=ORG, user_id=user_id, message_uuid=uuid, operations=[operation] if operation else [])


def _question():
    return parse_goal_draft_call(GOAL_QUESTION_TOOL, {"choices": ["About $1,000", "About $2,000", "Not sure"]})


def _draft(late=False):
    return parse_goal_draft_call(DRAFT_GOAL_TOOL, _car_goal(late))


class _Response:
    def __init__(self, status_code, body=None):
        self.status_code, self._body = status_code, body

    def json(self):
        return self._body


class _Client:
    """Calls the draft routes as one person, the way the web does (the route functions, with their auth argument)."""

    def __init__(self, db, as_user):
        self.db, self.user = db, _user(as_user)

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False

    def post(self, path, params):
        from src.routers import coach_goal_drafts as routes

        _, _, draft_uuid, action = path.strip("/").split("/")
        handler = {"add": routes.add_hub_goal_draft, "not-now": routes.drop_hub_goal_draft, "undo": routes.undo_hub_goal_draft_change}[action]
        try:
            return _Response(200, handler(draft_uuid, params["org_id"], self.user, self.db))
        except HTTPException as error:
            return _Response(error.status_code)


def _client(db, as_user):
    return _Client(db, as_user)


def _goals(db, user_id=LEARNER):
    return db.exec(select(Goal).where(Goal.owner_user_id == user_id)).all()


# CH-60 ------------------------------------------------------------------------------------

def test_CH60_coach_can_make_a_goal_from_any_chat_outside_a_focused_session():
    with _session() as db:
        _chat(db)
        state = drafting(db, None, ORG, LEARNER)
        assert state["scope"] == ASKING and "make a goal with them" in state["context"]
        assert [tool["name"] for tool in goal_edit_tools("openai", ASKING)] == [GOAL_QUESTION_TOOL, DRAFT_GOAL_TOOL]
        assert [tool["name"] for tool in goal_edit_tools("anthropic", ASKING)] == [GOAL_QUESTION_TOOL, DRAFT_GOAL_TOOL]
        # The calls arrive through the same parser as Coach's other goal tools.
        assert parse_goal_tool_call(GOAL_QUESTION_TOOL, {"choices": ["a", "b"]})["type"] == "goal_question"


def test_CH60_asking_coach_to_make_a_goal_is_no_longer_refused():
    from src.services import hub_actions

    assert not hasattr(hub_actions, "requests_plan_creation")
    assert "Never choose a goal" in hub_actions.CAPABILITY_POLICY_INSTRUCTIONS


# CH-61 ------------------------------------------------------------------------------------

def test_CH61_coach_asks_at_most_three_questions_one_at_a_time_with_choices():
    with _session() as db:
        for _ in range(MAX_QUESTIONS):
            asked = _reply(db, _question())
            assert asked["kind"] == "question" and asked["choices"] == ["About $1,000", "About $2,000", "Not sure"]
        assert _reply(db, _question()) is None  # a fourth question is left out
        state = drafting(db, "conversation_2", ORG, LEARNER)
        assert state["scope"] == DUE and "Ask no more questions" in state["context"]
        assert [tool["name"] for tool in goal_edit_tools("openai", DUE)] == [DRAFT_GOAL_TOOL]


def test_CH61_a_question_needs_two_to_four_choices_and_none_come_once_a_draft_shows():
    assert parse_goal_draft_call(GOAL_QUESTION_TOOL, {"choices": ["Only one"]}) is None
    assert len(parse_goal_draft_call(GOAL_QUESTION_TOOL, {"choices": list("abcdef")})["choices"]) == 4
    with _session() as db:
        _reply(db, _draft())
        assert _reply(db, _question()) is None
        assert drafting(db, "conversation_2", ORG, LEARNER)["scope"] == DRAFTING


# CH-62 ------------------------------------------------------------------------------------

def test_CH62_api_a_draft_makes_nothing_until_the_learner_adds_it():
    with _session() as db:
        draft = _reply(db, _draft())
        assert draft["kind"] == "draft" and draft["title"] == "Save $2,000 for a car"
        assert [(stage["title"], len(stage["steps"])) for stage in draft["stages"]] == [("Know the number", 3), ("Earn it", 4), ("Buy smart", 3)]
        assert _goals(db) == []
        with _client(db, LEARNER) as client:
            dropped = client.post(f"/hub/goal-drafts/{draft['draft_uuid']}/not-now", params={"org_id": ORG})
            assert dropped.status_code == 200 and dropped.json()["status"] == "dropped"
            # A dropped draft can't be added afterwards.
            assert client.post(f"/hub/goal-drafts/{draft['draft_uuid']}/add", params={"org_id": ORG}).status_code == 409
        assert _goals(db) == []
        # Not now ends this goal: Coach may ask again for the next one.
        assert drafting(db, "conversation_2", ORG, LEARNER)["scope"] == ASKING


def test_CH62_api_nobody_else_can_add_drop_or_undo_a_learners_draft():
    with _session() as db:
        _reply(db, _draft())
        changed = _reply(db, _draft(late=True))
        with _client(db, OTHER) as client:
            for action in ("add", "not-now", "undo"):
                response = client.post(f"/hub/goal-drafts/{changed['draft_uuid']}/{action}", params={"org_id": ORG})
                assert response.status_code == 404, action
        with _client(db, LEARNER) as client:  # the right person, in another organization
            assert client.post(f"/hub/goal-drafts/{changed['draft_uuid']}/add", params={"org_id": 99}).status_code == 404
        assert _goals(db) == [] and _goals(db, OTHER) == []
        assert db.exec(select(HubGoalDraft).where(HubGoalDraft.draft_uuid == changed["draft_uuid"])).one().status == "open"


def test_CH62_api_coach_cannot_add_a_question_as_if_it_were_a_draft():
    with _session() as db:
        asked = _reply(db, _question())
        with _client(db, LEARNER) as client:
            assert client.post(f"/hub/goal-drafts/{asked['draft_uuid']}/add", params={"org_id": ORG}).status_code == 404
        assert _goals(db) == []


# CH-63 ------------------------------------------------------------------------------------

def test_CH63_api_an_added_goal_is_the_learners_own_made_of_ordinary_steps_in_their_current_phase():
    with _session() as db:
        draft = _reply(db, _draft())
        db.add(LifePlan(plan_uuid="life_plan_1", user_id=LEARNER, creation_date="", update_date="", document={"start": "2026-01", "phases": [{"id": "hs", "title": "High school", "months": 36}]}))
        db.commit()
        assert goal_drafts.draft_dict(db, db.exec(select(HubGoalDraft)).one())["phase"] == "High school"
        with _client(db, LEARNER) as client:
            added = client.post(f"/hub/goal-drafts/{draft['draft_uuid']}/add", params={"org_id": ORG})
        assert added.status_code == 200 and added.json()["status"] == "added"
        goal = _goals(db)[0]
        assert added.json()["goal_uuid"] == goal.goal_uuid
        assert goal.title == "Save $2,000 for a car" and goal.subject_user_id == LEARNER and str(goal.ownership.value if hasattr(goal.ownership, "value") else goal.ownership) == "personal"
        stages = db.exec(select(GoalStage).where(GoalStage.goal_id == goal.id).order_by(GoalStage.position)).all()
        assert [stage.title for stage in stages] == ["Know the number", "Earn it", "Buy smart"]
        steps = db.exec(select(GoalStep).where(GoalStep.goal_id == goal.id)).all()
        assert len(steps) == 10 and {step.type for step in steps} == {"step"}
        # A goal in no phase follows the current one: the plan's phase lists are left alone.
        assert db.exec(select(LifePlan)).one().document["phases"][0].get("goals") in (None, [])
        # Adding twice makes one goal.
        with _client(db, LEARNER) as client:
            assert client.post(f"/hub/goal-drafts/{draft['draft_uuid']}/add", params={"org_id": ORG}).status_code == 409
        assert len(_goals(db)) == 1


def test_CH63_the_learner_can_change_any_of_the_added_goal_afterwards():
    from src.db.goals import GoalUpdate
    from src.services.goals.goals import update_goal

    with _session() as db:
        draft = _reply(db, _draft())
        added = goal_drafts.add_draft(db, _user(LEARNER), ORG, draft["draft_uuid"])
        assert update_goal(db, _user(LEARNER), added["goal_uuid"], GoalUpdate(title="Save for a used car"))["title"] == "Save for a used car"


def test_CH63_an_added_goal_shows_no_from_line_like_the_learners_other_own_goals():
    from src.db.goals import GoalCreate
    from src.services.goals.goals import list_my_goals, new_personal_goal

    with _session() as db:
        draft = _reply(db, _draft())
        added = goal_drafts.add_draft(db, _user(LEARNER), ORG, draft["draft_uuid"])
        new_personal_goal(db, _user(LEARNER), GoalCreate(title="Learn to cook"))
        rows = {row["goal_uuid"]: row for row in list_my_goals(db, _user(LEARNER))}
        assert rows[added["goal_uuid"]]["organization"] is None
        assert all(row["organization"] is None for row in rows.values())


# CH-64 ------------------------------------------------------------------------------------

def test_CH64_a_changed_draft_marks_what_changed_and_undo_puts_the_earlier_one_back():
    with _session() as db:
        first = _reply(db, _draft())
        changed = _reply(db, _draft(late=True))
        assert changed["changed"] and changed["title_changed"] and changed["can_undo"]
        assert changed["change_note"] == "the date, and one new step in stage 2"
        assert [(stage["changed"], stage["new_steps"]) for stage in changed["stages"]] == [(False, 0), (True, 1), (False, 0)]
        assert db.exec(select(HubGoalDraft).where(HubGoalDraft.draft_uuid == first["draft_uuid"])).one().status == "replaced"
        with _client(db, LEARNER) as client:
            restored = client.post(f"/hub/goal-drafts/{changed['draft_uuid']}/undo", params={"org_id": ORG})
        assert restored.status_code == 200
        assert restored.json()["draft_uuid"] == first["draft_uuid"] and restored.json()["status"] == "open"
        assert restored.json()["title"] == "Save $2,000 for a car" and not restored.json()["can_undo"]
        assert "Save $2,000 for a car\"" in drafting(db, "conversation_2", ORG, LEARNER)["context"]


def test_CH64_the_chat_history_shows_each_reply_with_its_question_or_draft():
    with _session() as db:
        _reply(db, _question())
        _reply(db, _draft())
        detail = conversation_detail(db, "conversation_2", ORG, LEARNER, [])
        assert [message["goal_draft"]["kind"] for message in detail["messages"]] == ["question", "draft"]


@pytest.mark.parametrize("arguments", [
    {"title": "", "stages": [{"title": "A", "steps": [{"title": "Do it", "description": "", "asks": "nothing"}]}]},
    {"title": "Goal", "stages": []},
    {"title": "Goal", "stages": [{"title": "A", "steps": []}]},
])
def test_CH62_an_incomplete_draft_is_never_shown(arguments):
    assert parse_goal_draft_call(DRAFT_GOAL_TOOL, {"why": "", "change_note": "", **arguments}) is None


# CH-62, UT-59 run 2: after the third answer the draft turn failed every time ("The advisor did not return a response")
# and Coach then asked a fourth question. The provider is called the way it is in the app, with the provider's API
# stood in for by a transport that answers the way the models did: a tool call with no words around it.


def _three_questions_asked(db):
    for _ in range(MAX_QUESTIONS):
        _reply(db, _question())
    return drafting(db, "conversation_2", ORG, LEARNER)["scope"]


async def _respond(provider_cls, scope, answer):
    from src.services.hub_advisor import AdvisorMessage

    captured = {}

    def handler(request):
        captured.update(json.loads(request.content))
        return httpx.Response(200, json=answer)

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        result = await provider_cls("test-key", "model-test", client, edit_scope=scope).respond([AdvisorMessage(role="user", content="About $2,000")], "safe-user")
    return result, captured


@pytest.mark.asyncio
async def test_CH62_after_the_third_answer_the_next_reply_must_be_the_draft_not_a_fourth_question():
    from src.services.hub_advisor import AnthropicMessagesProvider, OpenAIResponsesProvider

    with _session() as db:
        scope = _three_questions_asked(db)
    draft_call = {"type": "tool_use", "id": "t1", "name": DRAFT_GOAL_TOOL, "input": _car_goal(False)}
    _, sent = await _respond(AnthropicMessagesProvider, scope, {"model": "m", "content": [draft_call], "stop_reason": "tool_use", "usage": {}})
    assert sent["tool_choice"] == {"type": "tool", "name": DRAFT_GOAL_TOOL}
    assert [tool["name"] for tool in sent["tools"] if tool["name"].endswith("goal_question")] == []
    openai_call = {"type": "function_call", "name": DRAFT_GOAL_TOOL, "arguments": json.dumps(_car_goal(False))}
    _, sent = await _respond(OpenAIResponsesProvider, scope, {"model": "m", "output": [openai_call], "usage": {}})
    assert sent["tool_choice"] == {"type": "function", "name": DRAFT_GOAL_TOOL}
    # While questions are still allowed, Coach chooses.
    _, sent = await _respond(OpenAIResponsesProvider, ASKING, {"model": "m", "output": [openai_call], "usage": {}})
    assert sent["tool_choice"] == "auto"


@pytest.mark.asyncio
async def test_CH62_a_draft_with_no_words_around_it_still_reaches_the_learner():
    from src.services.hub_advisor import AnthropicMessagesProvider, OpenAIResponsesProvider

    draft_call = {"type": "tool_use", "id": "t1", "name": DRAFT_GOAL_TOOL, "input": _car_goal(False)}
    result, _ = await _respond(AnthropicMessagesProvider, DUE, {"model": "m", "content": [draft_call], "stop_reason": "tool_use", "usage": {}})
    assert result.text.startswith("Here's a draft of your goal") and result.goal_operations[0]["type"] == "goal_draft"
    openai_call = {"type": "function_call", "name": DRAFT_GOAL_TOOL, "arguments": json.dumps(_car_goal(False))}
    result, _ = await _respond(OpenAIResponsesProvider, DUE, {"model": "m", "output": [openai_call], "usage": {}})
    assert result.goal_operations[0]["title"] == "Save $2,000 for a car" and "Nothing is made until you add it" in result.text


@pytest.mark.asyncio
async def test_CH62_a_reply_with_no_words_and_no_draft_still_fails_plainly():
    from src.services.hub_advisor import AdvisorUnavailable, AnthropicMessagesProvider

    with pytest.raises(AdvisorUnavailable):
        await _respond(AnthropicMessagesProvider, DUE, {"model": "m", "content": [], "stop_reason": "end_turn", "usage": {}})


@pytest.mark.asyncio
async def test_CH62_a_whole_draft_has_room_to_be_written():
    from src.services.hub_advisor import MAX_OUTPUT_TOKENS, AnthropicMessagesProvider

    reply = {"model": "m", "content": [{"type": "text", "text": "Sure."}], "stop_reason": "end_turn", "usage": {}}
    _, sent = await _respond(AnthropicMessagesProvider, DUE, reply)
    assert sent["max_tokens"] >= goal_drafts.DRAFT_OUTPUT_TOKENS
    _, sent = await _respond(AnthropicMessagesProvider, None, reply)
    assert sent["max_tokens"] == MAX_OUTPUT_TOKENS
