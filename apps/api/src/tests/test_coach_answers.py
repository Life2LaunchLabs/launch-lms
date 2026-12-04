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
