"""GS-1 Welcome on the coach activity engine (DEV-289, Henry 2026-12-08), named after the rule each test proves.

Welcome is the sign-up chat with Coach, played as one coach activity thread outside any plan. The current phase and
the first plan come down as cards of their own, one at a time, with nothing assumed, and moments between them say
why. Every starter plan opens with a Welcome step that is already done for anyone welcomed.
"""

import asyncio

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from sqlmodel import select

from src.db.goals import Goal, GoalStep, StepProgress
from src.db.users import User
from src.services.coach import activity_turns as turns
from src.services.coach import welcome
from src.services.coach.welcome import WelcomeAction
from src.tests.test_goals import ADMIN, LEARNER, OTHER, _user
from src.tests.test_gs1_coach_onboarding import _all_starters, _phases, _session

ORDER = ["name", "about_phases", "phase", "phase_card", "about_goals", "goal", "plan_card", "all_set"]


def _act(db, user_id: int, action: str, **fields) -> dict:
    return asyncio.run(welcome.act(db, _user(user_id), WelcomeAction(action=action, **fields)))  # type: ignore[arg-type]


def _answer(db, user_id: int, beat_id: str, value) -> dict:
    _act(db, user_id, "answer", beat_id=beat_id, value=value)
    return _act(db, user_id, "done", beat_id=beat_id)


def _cards(view: dict) -> list[str]:
    return [item["beat_id"] for item in view["state"]["thread"] if item["kind"] == "card"]


def _beat(view: dict, beat_id: str) -> dict:
    return next(beat for beat in view["script"]["beats"] if beat["id"] == beat_id)


def _at(view: dict) -> str:
    return view["script"]["beats"][view["state"]["at"]]["id"]


def _keep_phase(db, user_id: int, **changes) -> dict:
    """Looks good on the phase card, with any changes."""
    suggested = welcome.view(db, _user(user_id))["cards"]["phase"]
    value = {key: suggested[key] for key in ("title", "starts", "months", "activity")}
    return _answer(db, user_id, "phase_card", {**value, **changes})


def _welcomed(db, user_id: int, phase: str = "High school, at school or home", goal: str = "Get my first job", plan_goal: str | None = None) -> dict:
    _act(db, user_id, "start")
    _answer(db, user_id, "name", "Mo")
    _act(db, user_id, "next")
    _answer(db, user_id, "phase", phase)
    _keep_phase(db, user_id)
    _act(db, user_id, "next")
    _answer(db, user_id, "goal", goal)
    _answer(db, user_id, "plan_card", {"goal": plan_goal})
    return _act(db, user_id, "next")


def _finish(db, user_id: int) -> dict:
    return welcome.finish(db, _user(user_id))


def _welcome_step_status(db, goal_uuid: str) -> str:
    goal = db.exec(select(Goal).where(Goal.goal_uuid == goal_uuid)).one()
    step = next(step for step in db.exec(select(GoalStep).where(GoalStep.goal_id == goal.id)).all() if (step.config or {}).get("builtin") == "welcome")
    progress = db.exec(select(StepProgress).where(StepProgress.step_id == step.id)).first()
    return str(getattr(progress.status, "value", progress.status)) if progress else "not_started"


def _welcome_starters(db) -> None:
    """The starter plans, each opening with the Welcome step as C-6 now seeds them."""
    from src.db.goals import GoalTemplate
    from src.services.goals import starter_plans, templates

    _all_starters(db)
    for template in db.exec(select(GoalTemplate).where(GoalTemplate.template_uuid.startswith("starter_plan_"))).all():  # type: ignore[union-attr]
        templates._store(db, template, templates._validated(db, template, starter_plans._with_welcome(template.document)))
        db.commit()
        templates.publish(db, _user(ADMIN), 1, template.template_uuid, "With Welcome")


def test_ch01_ch02_welcome_is_one_coach_thread_asking_name_then_phase_then_goal():
    with _session() as db:
        view = _act(db, LEARNER, "start")
        assert [beat["id"] for beat in view["script"]["beats"]] == ORDER
        assert _cards(view) == ["name"] and view["goal"]["goal_uuid"] == ""  # outside any plan
        view = _answer(db, LEARNER, "name", "Mo")
        # A moment says what a phase is and why it comes first.
        assert _at(view) == "about_phases" and _beat(view, "about_phases")["heading"] == "Nice to meet you, Mo!"
        assert "chapter of your life" in _beat(view, "about_phases")["says"]
        view = _act(db, LEARNER, "next")
        assert _cards(view) == ["name", "phase"]
        view = _answer(db, LEARNER, "phase", "Working")
        assert _cards(view)[-1] == "phase_card"
        assert any(item.get("text", "").startswith("Working, got it.") for item in view["state"]["thread"])
        # The thread keeps everything said so far, to scroll back through.
        assert [item["kind"] for item in view["state"]["thread"]].count("card") == 3


def test_gs1_the_phase_card_comes_after_the_phase_question_and_the_plan_card_after_the_goal_one():
    with _session() as db:
        _all_starters(db)
        _act(db, LEARNER, "start")
        _answer(db, LEARNER, "name", "Mo")
        _act(db, LEARNER, "next")
        view = _answer(db, LEARNER, "phase", "College or training")
        assert _at(view) == "phase_card" and view["cards"]["plan"] is None
        assert _beat(view, "phase_card")["card"]["type"] == "host"
        view = _keep_phase(db, LEARNER)
        assert _at(view) == "about_goals" and _beat(view, "about_goals")["heading"] == "Your phase is set"
        _act(db, LEARNER, "next")
        view = _answer(db, LEARNER, "goal", "Land an internship")
        assert _at(view) == "plan_card" and _cards(view)[-1] == "plan_card"
        plan = view["cards"]["plan"]
        assert plan["plan"] == "l" and plan["plan_preview"]["template_uuid"] == "starter_plan_l"
        assert [item["key"] for item in plan["other_goals"]] == ["major", "internship", "pay", "finish", "job"]
        view = _answer(db, LEARNER, "plan_card", {"goal": None})
        assert _at(view) == "all_set" and _beat(view, "all_set")["button"] == "Show me my phase"
        assert _act(db, LEARNER, "next")["state"]["finished"]


def test_ch03_the_name_question_offers_the_account_names_and_takes_a_typed_one():
    with _session() as db:
        user = db.get(User, LEARNER)
        user.first_name, user.last_name, user.username = "Maya", "Rivera", "maya"
        db.add(user)
        db.commit()
        view = _act(db, LEARNER, "start")
        card = _beat(view, "name")["card"]
        assert card["type"] == "pick_one" and card["choices"] == ["Maya", "Maya Rivera"] and card["own_options"]
        assert _answer(db, LEARNER, "name", "May")["state"]["answers"]["name"] == "May"  # typed, not on the list
    assert welcome.name_choices(None) == []


def test_ch05_the_goal_choices_follow_the_phase_given_with_not_sure_yet():
    with _session() as db:
        _act(db, LEARNER, "start")
        _answer(db, LEARNER, "name", "Mo")
        _act(db, LEARNER, "next")
        view = _answer(db, LEARNER, "phase", "College or training")
        assert _beat(view, "goal")["card"]["choices"] == ["Pick my major or program", "Land an internship", "Pay for school", "Stay on track to finish",
                                                           "Get a job after school", "Not sure yet"]


def test_ch03_typing_in_the_chat_gets_an_answer_from_coach_instead_of_moving_on(monkeypatch):
    async def coach(db, user_id, context):
        assert "first minutes" in context["brief"] and context["learner_message"] == "why do you need this?"
        return turns.Turn("So your first plan is about what you came for.", "talk")

    from src.services.coach import activity_runs

    monkeypatch.setattr(turns, "coach_turn", coach)
    monkeypatch.setattr(activity_runs, "_rate_limited", lambda user_id: False)
    with _session() as db:
        _act(db, LEARNER, "start")
        view = _act(db, LEARNER, "say", text="why do you need this?")
        said = [item for item in view["state"]["thread"] if item["kind"] in ("learner", "coach")][-2:]
        assert [item["text"] for item in said] == ["why do you need this?", "So your first plan is about what you came for."]
        assert view["state"]["at"] == 0 and "name" not in view["state"]["answers"]  # still on the name question


def test_ch07_each_question_can_be_skipped_and_uses_its_default():
    with _session() as db:
        _all_starters(db)
        _act(db, LEARNER, "start")
        _act(db, LEARNER, "pass")
        _act(db, LEARNER, "next")
        view = _act(db, LEARNER, "pass")
        assert view["cards"]["phase"]["title"] == "Getting started"
        # The phase card is never skipped: it is shown to keep or change.
        with pytest.raises(HTTPException) as skipped:
            _act(db, LEARNER, "pass")
        assert skipped.value.status_code == 409
        _keep_phase(db, LEARNER)
        _act(db, LEARNER, "next")
        view = _act(db, LEARNER, "pass")
        assert view["cards"]["plan"]["plan"] == "f" and view["cards"]["plan"]["plan_preview"]["template_uuid"] == "starter_plan_f"
        assert set(view["state"]["answers"]) == {"phase_card"}


def test_gs1_nothing_about_the_first_phase_is_assumed_it_is_shown_to_keep_or_change():
    with _session() as db:
        _all_starters(db)
        _act(db, LEARNER, "start")
        _answer(db, LEARNER, "name", "Mo")
        _act(db, LEARNER, "next")
        view = _answer(db, LEARNER, "phase", "High school, at school or home")
        phase = view["cards"]["phase"]
        assert set(phase) == {"title", "starts", "months", "activity", "phase_key"}
        assert phase["title"] == "High school" and phase["activity"] == {"kind": "learning", "level": "high"}
        _keep_phase(db, LEARNER, title="Junior year", starts="2026-08", months=10, activity=None)
        _act(db, LEARNER, "next")
        _answer(db, LEARNER, "goal", "Get my first job")
        _answer(db, LEARNER, "plan_card", {"goal": None})
        _act(db, LEARNER, "next")
        result = _finish(db, LEARNER)
        saved = _phases(db, LEARNER)[0]
        assert (saved["title"], saved["starts"], saved["months"], saved["activities"]) == ("Junior year", "2026-08", 10, [])
        assert result["goal_uuid"] and saved["goals"] == [result["goal_uuid"]] and result["phase_id"] == saved["id"]


def test_gs1_the_plan_card_swaps_for_another_of_the_phases_plans_and_nothing_else():
    with _session() as db:
        _all_starters(db)
        _welcomed(db, LEARNER, plan_goal="pay")
        assert _finish(db, LEARNER)["plan"] == "h"
    with _session() as db:
        _act(db, LEARNER, "start")
        _answer(db, LEARNER, "name", "Mo")
        _act(db, LEARNER, "next")
        _answer(db, LEARNER, "phase", "Working")
        with pytest.raises(HTTPException) as odd:
            _act(db, LEARNER, "answer", beat_id="phase_card", value={"title": "", "starts": "2026-13", "months": 0})
        assert odd.value.status_code == 422
        _keep_phase(db, LEARNER)
        _act(db, LEARNER, "next")
        _answer(db, LEARNER, "goal", "Change careers")
        with pytest.raises(HTTPException) as other:
            _act(db, LEARNER, "answer", beat_id="plan_card", value={"goal": "major"})  # a college goal, not a working one
        assert other.value.status_code == 422


def test_ch07_skip_the_rest_and_finish_still_shows_the_phase_and_plan_cards():
    with _session() as db:
        _all_starters(db)
        _act(db, LEARNER, "start")
        _answer(db, LEARNER, "name", "Mo")
        view = _act(db, LEARNER, "wrap")
        assert _at(view) == "phase_card" and not view["state"]["finished"]
        assert view["cards"]["phase"]["title"] == "Getting started"
        _keep_phase(db, LEARNER)
        view = _act(db, LEARNER, "wrap")
        assert _at(view) == "plan_card"
        _answer(db, LEARNER, "plan_card", {"goal": None})
        assert _act(db, LEARNER, "wrap")["state"]["finished"]
        assert _finish(db, LEARNER)["phase_title"] == "Getting started"


def test_gs1_finishing_needs_both_cards_kept():
    with _session() as db:
        _all_starters(db)
        _act(db, LEARNER, "start")
        with pytest.raises(HTTPException) as early:
            _finish(db, LEARNER)
        assert early.value.status_code == 409 and _phases(db, LEARNER) == []


def test_gs1_welcome_runs_once():
    with _session() as db:
        _all_starters(db)
        _welcomed(db, LEARNER)
        _finish(db, LEARNER)
        with pytest.raises(HTTPException) as again:
            _finish(db, LEARNER)
        assert again.value.status_code == 409
        assert len(db.exec(select(Goal).where(Goal.subject_user_id == LEARNER)).all()) == 1


def test_gs1_every_starter_plan_opens_with_welcome_already_done_for_someone_welcomed():
    from src.db.goals import GoalSource, GoalTemplate
    from src.services.goals import templates
    from src.services.goals.issue import issue_goal

    with _session() as db:
        _welcome_starters(db)
        _welcomed(db, LEARNER)
        result = _finish(db, LEARNER)
        assert _welcome_step_status(db, result["goal_uuid"]) == "completed"
        # Another starter plan given later starts with Welcome done too.
        template = db.exec(select(GoalTemplate).where(GoalTemplate.template_uuid == "starter_plan_o")).one()
        later = issue_goal(db, template, templates.published_version(db, template), subject_user_id=LEARNER, source=GoalSource.TEMPLATE)
        db.commit()
        assert _welcome_step_status(db, later.goal_uuid) == "completed"


def test_gs1_a_plan_given_before_welcome_has_its_welcome_step_done_when_welcome_is_finished():
    from src.db.goals import GoalSource, GoalTemplate
    from src.services.goals import templates
    from src.services.goals.issue import issue_goal

    with _session() as db:
        _welcome_starters(db)
        template = db.exec(select(GoalTemplate).where(GoalTemplate.template_uuid == "starter_plan_g")).one()
        given = issue_goal(db, template, templates.published_version(db, template), subject_user_id=LEARNER, source=GoalSource.TEMPLATE)
        db.commit()
        assert _welcome_step_status(db, given.goal_uuid) == "not_started"
        _welcomed(db, LEARNER)
        _finish(db, LEARNER)
        assert _welcome_step_status(db, given.goal_uuid) == "completed"


def test_gs1_a_learner_reads_and_plays_only_their_own_welcome():
    """Safety: the thread lives on the account; another signed-in person gets their own, never someone else's."""
    with _session() as db:
        _welcomed(db, LEARNER)
        theirs = welcome.view(db, _user(OTHER))
        assert theirs["state"] is None and theirs["cards"] == {"phase": None, "plan": None}
        _act(db, OTHER, "start")
        assert welcome.view(db, _user(LEARNER))["state"]["answers"]["name"] == "Mo"


def test_gs1_welcome_needs_the_signed_in_learner():
    from src.core.events.database import get_db_session
    from src.routers import onboarding as onboarding_router

    with _session() as db:
        _all_starters(db)
        app = FastAPI()
        app.include_router(onboarding_router.router, prefix="/onboarding")
        app.dependency_overrides[get_db_session] = lambda: db
        with TestClient(app) as client:
            assert client.get("/onboarding/welcome").status_code == 401
            assert client.post("/onboarding/welcome", json={"action": "start"}).status_code == 401
            assert client.post("/onboarding/welcome/finish").status_code == 401
        assert _phases(db, LEARNER) == [] and db.exec(select(Goal)).all() == []


def test_gs1_a_profile_save_never_overwrites_or_shows_the_welcome_chat():
    from src.db.users import UserReadPublic

    with _session() as db:
        _welcomed(db, LEARNER)
        user = db.get(User, LEARNER)
        public = UserReadPublic.model_validate({**user.model_dump(), "details": user.details})
        assert "welcome" not in (public.details or {})


def test_c6_a_starter_plan_drafted_before_welcome_gets_it_first_once():
    from src.db.goals import GoalTemplate
    from src.services.goals import starter_plans, templates

    with _session() as db:
        starter_plans.sync_starter_plans(db)
        a = db.exec(select(GoalTemplate).where(GoalTemplate.template_uuid == "starter_plan_a")).one()
        # As made before Welcome existed: no Welcome step, no mark.
        old = {**a.document, "stages": [{**a.document["stages"][0], "steps": a.document["stages"][0]["steps"][1:]}, *a.document["stages"][1:]]}
        templates._store(db, a, old)
        a.draft = {key: value for key, value in a.draft.items() if key != starter_plans.WELCOME_ADDED}
        db.add(a)
        db.commit()
        starter_plans.sync_starter_plans(db)
        assert a.document["stages"][0]["steps"][0]["config"]["builtin"] == "welcome"
        # Taken out by an admin, it stays out.
        templates._store(db, a, old)
        db.commit()
        starter_plans.sync_starter_plans(db)
        assert a.document["stages"][0]["steps"][0]["config"].get("builtin") != "welcome"
