"""CO-4 (DEV-304): Coach's answers.

Tests are named after the rules they prove. CH-35 is a safety rule, so its API tests try the forbidden thing:
getting Coach to suggest, or the learner to save, a change to a plan an organization gave them, and acting as the
wrong person.
"""

import pytest
from fastapi import HTTPException
from sqlmodel import select

from src.db.hub import HubEditRunEvent
from src.routers.hub import apply_coach_stage, apply_coach_step, start_hub_goal_session
from src.services.coach.emotes import EMOTE_RULES, MAX_FOLLOW_UPS, split_follow_ups, with_reply_emote
from src.services.goals.coach_apply import CoachStageCreate, CoachStepCreate
from src.services.goals.coach_sessions import GoalSessionStart, session_target
from src.services.goals.coach_tools import GOAL_STAGES_TOOL, parse_goal_tool_call, record_goal_proposals
from src.services.hub_advisor import AdvisorResult
from src.tests.test_goal_coach import _personal, _run
from src.tests.test_goals import LEARNER, OTHER, _issue, _published, _session, _user


def _stage():
    return parse_goal_tool_call(GOAL_STAGES_TOOL, {"stages": [{"title": "Get experience", "description": "", "timing": ""}]})


def _given_plan(db):
    return _issue(db, _published(db, {"type": "task", "title": "Visit a campus"}))


class _Hint:
    surface = "goal"

    def __init__(self, entity_id):
        self.entity_id = entity_id


def test_CH35_api_coach_never_suggests_changes_to_a_plan_an_organization_gave():
    with _session() as db:
        given = _given_plan(db)
        _, run = _run(db, scope_kind="goal", target_uuid=given.goal_uuid)
        assert record_goal_proposals(db, run.run_uuid, [_stage()]) == []
        assert db.exec(select(HubEditRunEvent).where(HubEditRunEvent.run_id == run.id)).all() == []
        # Coach doesn't even offer to plan it from the plan's page.
        assert session_target(db, LEARNER, _Hint(given.goal_uuid)) is None


def test_CH35_api_a_planning_session_cannot_start_on_a_plan_an_organization_gave():
    with _session() as db:
        given = _given_plan(db)
        _run(db, scope_kind="goal", target_uuid="unused")  # makes the Coach tables
        with pytest.raises(HTTPException):
            start_hub_goal_session(given.goal_uuid, 1, GoalSessionStart(), _user(LEARNER), db)


def test_CH35_api_the_learner_cannot_save_a_coach_change_to_a_plan_an_organization_gave():
    with _session() as db:
        given = _given_plan(db)
        with pytest.raises(HTTPException) as stage:
            apply_coach_stage(given.goal_uuid, CoachStageCreate(title="Mine", request_key="hub_stage_x"), _user(LEARNER), db)
        with pytest.raises(HTTPException) as step:
            apply_coach_step(given.goal_uuid, CoachStepCreate(type="task", title="Mine", request_key="hub_step_x"), _user(LEARNER), db)
        assert stage.value.status_code in {403, 404} and step.value.status_code in {403, 404}


def test_CH35_api_another_person_cannot_save_coach_changes_to_a_learners_own_goal():
    with _session() as db:
        goal_uuid, _ = _personal(db)
        with pytest.raises(HTTPException) as other:
            apply_coach_stage(goal_uuid, CoachStageCreate(title="Intrude", request_key="hub_stage_y"), _user(OTHER), db)
        assert other.value.status_code == 404


def test_CH34_on_the_learners_own_goal_coach_suggests_and_nothing_changes_until_they_add_it():
    with _session() as db:
        goal_uuid, _ = _personal(db)
        _, run = _run(db, scope_kind="goal", target_uuid=goal_uuid)
        from src.services.goals import goals

        before = [stage["title"] for stage in goals.get_goal(db, _user(LEARNER), goal_uuid)["stages"]]
        assert [item["type"] for item in record_goal_proposals(db, run.run_uuid, [_stage()])] == ["add_goal_stages"]
        assert [stage["title"] for stage in goals.get_goal(db, _user(LEARNER), goal_uuid)["stages"]] == before
        added = apply_coach_stage(goal_uuid, CoachStageCreate(title="Get experience", request_key="hub_stage_z"), _user(LEARNER), db)
        assert "Get experience" in [stage["title"] for stage in added["stages"]]


def test_CH32_coach_answers_in_a_few_sentences_with_up_to_three_follow_ups():
    assert "a few short sentences" in EMOTE_RULES and "up to three follow-ups" in EMOTE_RULES
    text, follow_ups = split_follow_ups(
        "That's normal. We'll use school and clubs.\n[follow-up: Let's do it]\n[Follow-up: Show me an example]\n"
        "[follow-up: let's do it]\n[follow-up: Later]\n[follow-up: One too many]"
    )
    assert text == "That's normal. We'll use school and clubs."
    assert follow_ups == ("Let's do it", "Show me an example", "Later") and len(follow_ups) == MAX_FOLLOW_UPS


def test_CH32_follow_up_tags_never_reach_the_learner_and_inline_brackets_stay():
    result = with_reply_emote(AdvisorResult(text="[face:cheer] Nice! Try [this] next.\n[follow-up: What's next?]", model="m"), lambda text: text)
    assert (result.text, result.emote, result.follow_ups) == ("Nice! Try [this] next.", "cheer", ("What's next?",))
    assert with_reply_emote(AdvisorResult(text="Plain answer.", model="m"), lambda text: text).follow_ups == ()


# UT-59 run 2: asked for "one new step" in an ordinary chat on her own goal, Coach wrote the step out in prose; on the
# plan her school gave, it refused but still wrote the steps out. Coach now has the goal's change tools in any chat on
# the learner's own goal, and none on a plan an organization gave, where it is told not to suggest changes in words.

from src.db.hub import HubConversation, HubEditRun  # noqa: E402
from src.services.coach.goal_drafts import ASKING  # noqa: E402
from src.services.coach.page_goal import on_page_goal, propose_on_page_goal  # noqa: E402
from src.services.goals.coach_tools import CONCLUDE_EDIT_TOOL, GOAL_STEPS_TOOL, goal_edit_tools  # noqa: E402
from src.tests.test_goal_coach import _hub, _steps  # noqa: E402

_DRAFTING = {"scope": ASKING, "context": "<goal_drafting/>"}


def _chat(db):
    _hub(db)
    db.add(HubConversation(conversation_uuid="conversation_page", org_id=1, user_id=LEARNER, title="Chat"))
    db.commit()
    return "conversation_page"


def _new_step():
    from src.services.goals.coach_tools import parse_goal_tool_call

    return parse_goal_tool_call(GOAL_STEPS_TOOL, _steps({"title": "Choose three places to apply"}))


def _step_titles(db, goal_uuid):
    from src.services.goals import goals

    return [step["title"] for stage in goals.get_goal(db, _user(LEARNER), goal_uuid)["stages"] for step in stage["steps"]]


def test_CH34_api_in_an_ordinary_chat_on_their_own_goal_coach_has_the_change_tools_not_just_words():
    with _session() as db:
        goal_uuid, _ = _personal(db)
        target = session_target(db, LEARNER, _Hint(goal_uuid))
        page = on_page_goal(db, _DRAFTING, target, _Hint(goal_uuid), LEARNER)
        names = [tool["name"] for tool in goal_edit_tools("openai", page["scope"])]
        assert GOAL_STEPS_TOOL in names and CONCLUDE_EDIT_TOOL not in names
        assert "never write the suggested steps" in page["context"] and "Why this career?" in page["context"]


def test_CH34_api_a_step_coach_suggests_in_chat_is_a_change_card_and_nothing_changes_until_they_add_it():
    with _session() as db:
        goal_uuid, _ = _personal(db)
        conversation = _chat(db)
        before = _step_titles(db, goal_uuid)
        cards, run = propose_on_page_goal(db, org_id=1, user_id=LEARNER, target=session_target(db, LEARNER, _Hint(goal_uuid)),
                                          conversation_uuid=conversation, operations=[_new_step()], resources=[])
        assert [card["type"] for card in cards] == ["add_goal_steps"] and run["scope"]["target_uuid"] == goal_uuid
        assert _step_titles(db, goal_uuid) == before
        # A reply with no change starts nothing.
        assert propose_on_page_goal(db, org_id=1, user_id=LEARNER, target=None, conversation_uuid=conversation, operations=[_new_step()], resources=[]) == ([], None)


def test_CH35_api_on_a_plan_an_organization_gave_coach_gets_no_change_tools_and_is_told_not_to_suggest_in_words():
    with _session() as db:
        given = _given_plan(db)
        page = on_page_goal(db, _DRAFTING, session_target(db, LEARNER, _Hint(given.goal_uuid)), _Hint(given.goal_uuid), LEARNER)
        names = [tool["name"] for tool in goal_edit_tools("openai", page["scope"])]
        assert GOAL_STEPS_TOOL not in names
        assert "Never suggest changes to it" in page["context"] and "not even as examples" in page["context"]


def test_CH35_api_a_change_card_coach_makes_anyway_on_a_plan_an_organization_gave_is_dropped_and_nothing_starts():
    with _session() as db:
        given = _given_plan(db)
        conversation = _chat(db)
        before = _step_titles(db, given.goal_uuid)
        # Even naming the plan as if it were the page's own goal gets no card and no planning session.
        forged = {"goal_uuid": given.goal_uuid, "title": "Find your path"}
        assert propose_on_page_goal(db, org_id=1, user_id=LEARNER, target=forged, conversation_uuid=conversation, operations=[_new_step()], resources=[]) == ([], None)
        assert db.exec(select(HubEditRun)).all() == []
        assert _step_titles(db, given.goal_uuid) == before


# ---- DEV-356 (D3): a step Coach offers in chat shows there as a plan change card ------------------------------------


def _second_chat(db, uuid="conversation_later", user=LEARNER):
    db.add(HubConversation(conversation_uuid=uuid, org_id=1, user_id=user, title="Later"))
    db.commit()
    return uuid


def _step_proposals(db, conversation_uuid):
    conversation = db.exec(select(HubConversation).where(HubConversation.conversation_uuid == conversation_uuid)).one()
    runs = db.exec(select(HubEditRun).where(HubEditRun.conversation_id == conversation.id)).all()
    return [event for run in runs for event in db.exec(select(HubEditRunEvent).where(HubEditRunEvent.run_id == run.id, HubEditRunEvent.kind == "steps.proposed")).all()]


def test_D3_a_step_asked_for_in_a_new_chat_shows_in_that_chat_while_the_goals_session_ran_in_another():
    with _session() as db:
        goal_uuid, _ = _personal(db)
        first = _chat(db)
        target = session_target(db, LEARNER, _Hint(goal_uuid))
        _, earlier = propose_on_page_goal(db, org_id=1, user_id=LEARNER, target=target, conversation_uuid=first, operations=[_new_step()], resources=[])
        later = _second_chat(db)
        cards, run = propose_on_page_goal(db, org_id=1, user_id=LEARNER, target=target, conversation_uuid=later, operations=[_new_step()], resources=[])
        # The card is recorded in the chat the learner asked in, in a session running there.
        assert [card["type"] for card in cards] == ["add_goal_steps"] and run["run_uuid"] != earlier["run_uuid"] and run["status"] == "active"
        assert len(_step_proposals(db, later)) == 1
        # The earlier chat's session ended; its suggestion is still there to settle on the goal page.
        assert db.exec(select(HubEditRun).where(HubEditRun.run_uuid == earlier["run_uuid"])).one().status == "cancelled"
        assert len(_step_proposals(db, first)) == 1


def test_D3_a_new_step_is_a_card_even_while_an_earlier_suggested_step_waits():
    with _session() as db:
        goal_uuid, _ = _personal(db)
        chat = _chat(db)
        target = session_target(db, LEARNER, _Hint(goal_uuid))
        propose_on_page_goal(db, org_id=1, user_id=LEARNER, target=target, conversation_uuid=chat, operations=[_new_step()], resources=[])
        cards, _ = propose_on_page_goal(db, org_id=1, user_id=LEARNER, target=target, conversation_uuid=chat, operations=[_new_step()], resources=[])
        assert [card["type"] for card in cards] == ["add_goal_steps"] and len(_step_proposals(db, chat)) == 2
        # New stages still wait until the waiting steps are settled.
        assert propose_on_page_goal(db, org_id=1, user_id=LEARNER, target=target, conversation_uuid=chat, operations=[_stage()], resources=[])[0] == []


def test_D3_api_another_persons_chat_cannot_end_or_take_over_the_learners_goal_session():
    with _session() as db:
        goal_uuid, _ = _personal(db)
        chat = _chat(db)
        _, run = propose_on_page_goal(db, org_id=1, user_id=LEARNER, target=session_target(db, LEARNER, _Hint(goal_uuid)), conversation_uuid=chat, operations=[_new_step()], resources=[])
        theirs = _second_chat(db, "conversation_other", OTHER)
        forged = {"goal_uuid": goal_uuid, "title": "Design career"}
        assert propose_on_page_goal(db, org_id=1, user_id=OTHER, target=forged, conversation_uuid=theirs, operations=[_new_step()], resources=[]) == ([], None)
        assert db.exec(select(HubEditRun).where(HubEditRun.run_uuid == run["run_uuid"])).one().status == "active"
        assert _step_proposals(db, theirs) == []
