"""A new goal set up as a coach activity (Henry, 2026-12-08), played outside any plan like Welcome.

Named after what each test proves: the questions in order, each answer landing on the draft, plans offered on a card
of their own, every question skippable, Skip to my goal, and the thread kept to its owner.
"""

import asyncio

import pytest
from fastapi import HTTPException
from sqlmodel import select

from src.db.goals import Goal, GoalStage
from src.db.users import User, UserReadPublic
from src.services.coach import goal_setup
from src.services.coach.goal_setup import SetupAction
from src.services.goals import launch
from src.tests.test_goals import LEARNER, OTHER, _published, _session, _user


def _act(db, user_id: int, goal_uuid: str, action: str, **fields) -> dict:
    return asyncio.run(goal_setup.act(db, _user(user_id), goal_uuid, SetupAction(action=action, **fields)))  # type: ignore[arg-type]


def _answer(db, goal_uuid: str, beat_id: str, value, user_id: int = LEARNER) -> dict:
    _act(db, user_id, goal_uuid, "answer", beat_id=beat_id, value=value)
    return _act(db, user_id, goal_uuid, "done", beat_id=beat_id)


def _at(view: dict) -> str:
    return view["script"]["beats"][view["state"]["at"]]["id"]


def _goal(db, goal_uuid: str) -> Goal:
    db.expire_all()
    return db.exec(select(Goal).where(Goal.goal_uuid == goal_uuid)).one()


def _draft(db) -> str:
    return launch.start(db, _user(LEARNER), org_id=1)["goal"]["goal_uuid"]


def test_new_goal_setup_asks_one_thing_at_a_time_and_each_answer_lands_on_the_draft():
    with _session() as db:
        template = _published(db, {"type": "task", "title": "Visit three campuses"})
        goal_uuid = _draft(db)
        view = _act(db, LEARNER, goal_uuid, "start")
        assert [beat["id"] for beat in view["script"]["beats"]] == ["goal", "why", "size_up", "size", "start", "help", "plan_card", "ready"]
        assert view["activity"]["title"] == "New goal" and view["state"]["thread"][-1] == {"id": "t3", "kind": "card", "beat_id": "goal"}
        view = _answer(db, goal_uuid, "goal", "Get into  college")
        assert _goal(db, goal_uuid).title == "Get into college" and _goal(db, goal_uuid).status == "draft"
        assert any(item.get("text") == "Get into college. I like it. Why does it matter to you?" for item in view["state"]["thread"])
        view = _answer(db, goal_uuid, "why", "First in my family")
        assert _at(view) == "size_up"  # a moment between
        _act(db, LEARNER, goal_uuid, "next")
        _answer(db, goal_uuid, "size", "A year or more")
        _answer(db, goal_uuid, "start", "Some steps done")
        view = _answer(db, goal_uuid, "help", "I'll steer")
        goal = _goal(db, goal_uuid)
        assert (goal.description, goal.coach_cadence, goal.details) == ("First in my family", "monthly", {"size": "year", "starting_point": "started"})
        # Plans that fit come down as a card of their own.
        assert _at(view) == "plan_card" and [item["title"] for item in view["cards"]["plans"]] == ["College ready"]
        view = _answer(db, goal_uuid, "plan_card", {"template_uuid": template.template_uuid})
        assert _at(view) == "ready" and _goal(db, goal_uuid).details["template_uuid"] == template.template_uuid
        assert _act(db, LEARNER, goal_uuid, "next")["state"]["finished"]
        result = goal_setup.finish(db, _user(LEARNER), goal_uuid)
        goal = _goal(db, goal_uuid)
        assert result["status"] == "active" and goal.source == "template"
        assert db.exec(select(GoalStage).where(GoalStage.goal_id == goal.id)).all()


def test_new_goal_setup_every_question_can_be_skipped_and_skip_to_my_goal_finishes():
    with _session() as db:
        goal_uuid = _draft(db)
        _act(db, LEARNER, goal_uuid, "start")
        view = _act(db, LEARNER, goal_uuid, "pass")
        assert _at(view) == "why" and _goal(db, goal_uuid).title == launch.UNNAMED_DRAFT_TITLE
        view = _act(db, LEARNER, goal_uuid, "wrap")
        assert view["state"]["finished"]
        goal_setup.finish(db, _user(LEARNER), goal_uuid)
        goal = _goal(db, goal_uuid)
        assert (goal.status, goal.title) == ("active", "My new goal")  # never named: a name to change
        with pytest.raises(HTTPException) as again:
            goal_setup.finish(db, _user(LEARNER), goal_uuid)
        assert again.value.status_code == 409


def test_new_goal_setup_offers_no_plan_card_when_no_plan_fits_and_takes_only_offered_plans():
    with _session() as db:
        goal_uuid = _draft(db)
        view = _act(db, LEARNER, goal_uuid, "start")
        assert "plan_card" not in [beat["id"] for beat in view["script"]["beats"]]
    with _session() as db:
        _published(db, {"type": "task", "title": "Visit three campuses"})
        goal_uuid = _draft(db)
        _act(db, LEARNER, goal_uuid, "start")
        _act(db, LEARNER, goal_uuid, "wrap")
        with pytest.raises(HTTPException) as early:
            _act(db, LEARNER, goal_uuid, "answer", beat_id="plan_card", value={"template_uuid": None})
        assert early.value.status_code == 422  # the card isn't in the chat
    with _session() as db:
        _published(db, {"type": "task", "title": "Visit three campuses"})
        goal_uuid = _draft(db)
        _act(db, LEARNER, goal_uuid, "start")
        for action in ("pass", "pass", "next", "pass", "pass", "pass"):
            view = _act(db, LEARNER, goal_uuid, action)
        assert _at(view) == "plan_card"
        with pytest.raises(HTTPException) as other:
            _act(db, LEARNER, goal_uuid, "answer", beat_id="plan_card", value={"template_uuid": "someone_elses_plan"})
        assert other.value.status_code == 422


def test_new_goal_setup_is_only_for_the_drafts_owner_and_kept_private():
    """Safety: someone else can't read, play or finish another learner's draft setup, and the chat isn't public."""
    with _session() as db:
        goal_uuid = _draft(db)
        _act(db, LEARNER, goal_uuid, "start")
        _answer(db, goal_uuid, "goal", "Get into college")
        for attempt in (lambda: goal_setup.view(db, _user(OTHER), goal_uuid), lambda: _act(db, OTHER, goal_uuid, "start"),
                        lambda: goal_setup.finish(db, _user(OTHER), goal_uuid)):
            with pytest.raises(HTTPException) as refused:
                attempt()
            assert refused.value.status_code == 404
        assert _goal(db, goal_uuid).status == "draft"
        user = db.get(User, LEARNER)
        assert goal_uuid in user.details["goal_setup"]
        public = UserReadPublic.model_validate({**user.model_dump(), "details": user.details})
        assert "goal_setup" not in (public.details or {})


def test_new_goal_from_a_starter_plan_has_its_welcome_step_done_for_someone_welcomed():
    from src.db.goals import GoalStep, GoalTemplate, StepProgress
    from src.db.life_plans import LifePlan
    from src.tests.test_gs1_welcome import _welcome_starters

    with _session() as db:
        _welcome_starters(db)
        db.add(LifePlan(plan_uuid="lifeplan_t", user_id=LEARNER, document={"phases": [{"id": "p1", "title": "High school"}]}, revision=1, creation_date="", update_date=""))
        db.commit()
        goal_uuid = _draft(db)
        template = db.exec(select(GoalTemplate).where(GoalTemplate.template_uuid == "starter_plan_i")).one()
        goal = _goal(db, goal_uuid)
        goal.details = {"template_uuid": template.template_uuid}
        db.add(goal)
        db.commit()
        goal_setup.finish(db, _user(LEARNER), goal_uuid)
        goal = _goal(db, goal_uuid)
        step = next(step for step in db.exec(select(GoalStep).where(GoalStep.goal_id == goal.id)).all() if (step.config or {}).get("builtin") == "welcome")
        progress = db.exec(select(StepProgress).where(StepProgress.step_id == step.id)).first()
        assert progress is not None and str(getattr(progress.status, "value", progress.status)) == "completed"
