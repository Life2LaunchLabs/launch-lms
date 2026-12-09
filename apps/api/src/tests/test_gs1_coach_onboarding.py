"""GS-1 onboarding with Coach (DEV-289): rules CH-02 to CH-09, named after the rule each test proves."""

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from sqlmodel import select

from src.db.goals import Goal
from src.db.life_plans import LifePlan
from src.db.users import User
from src.services.goals import coach_onboarding as onboarding
from src.services.goals.coach_onboarding import OnboardingAnswers
from src.tests.test_goals import ADMIN, LEARNER, OTHER, _session as _goal_session, _user


def _session():
    db = _goal_session()
    from src.db.portfolio import TimelineEntry

    for table in (LifePlan.__table__, TimelineEntry.__table__):
        table.create(db.get_bind(), checkfirst=True)
    return db


def _starter(db, letter: str, publish: bool = True) -> None:
    """A starter plan in the platform organization (org 1, the owner organization), as C-6 makes them."""
    from src.db.goals import GoalTemplate
    from src.services.goals import templates

    created = templates.create_template(db, _user(ADMIN), 1, {"template": {"title": onboarding.PLANS[letter]}, "stages": [
        {"key": "one", "title": "Look around", "steps": [{"key": "s1", "type": "task", "title": "Pathway profiler"}, {"key": "s2", "type": "task", "title": "Save three careers"}]},
        {"key": "two", "title": "Sketch it", "steps": [{"key": "s3", "type": "task", "title": "What's next"}]},
    ]})
    if publish:
        templates.publish(db, _user(ADMIN), 1, created["template_uuid"], "First")
    template = db.exec(select(GoalTemplate).where(GoalTemplate.template_uuid == created["template_uuid"])).one()
    template.template_uuid = f"starter_plan_{letter}"
    db.add(template)
    db.commit()


def _all_starters(db) -> None:
    for letter in onboarding.PLANS:
        _starter(db, letter)


def _phases(db, user_id: int) -> list[dict]:
    """The learner's phases as the pages read them: what they do there comes from their experiences (PL-15)."""
    from src.services import experiences

    plan = db.exec(select(LifePlan).where(LifePlan.user_id == user_id)).first()
    return experiences.filled(db, user_id, plan.document).get("phases", []) if plan else []


def test_ch02_ch03_coach_offers_choices_at_each_question_in_order():
    offered = onboarding.choices()
    assert [phase["key"] for phase in offered["phases"]] == ["middle", "high", "college", "working"]  # Something else is typed
    assert all(offered["goals"][key] for key in onboarding.PHASES)
    # Each question also takes a typed answer: a typed phase and a typed goal are both accepted.
    resolved = onboarding.resolve(OnboardingAnswers(phase_text="Taking care of my grandma", goal_text="find work nearby"))
    assert resolved["phase_key"] == "other" and resolved["phase_title"] == "Taking care of my grandma" and resolved["plan"] == "i"


def test_ch04_middle_and_high_school_say_they_include_school_at_home():
    labels = {phase["key"]: phase for phase in onboarding.choices()["phases"]}
    assert labels["middle"]["label"] == "Middle school" and "home" in labels["middle"]["detail"]
    assert labels["high"]["label"] == "High school" and "home" in labels["high"]["detail"]
    assert labels["college"]["label"] == "College or training" and labels["working"]["label"] == "Working"


def test_ch04_the_phase_answer_creates_the_first_phase_and_the_name_goes_on_the_profile():
    with _session() as db:
        _all_starters(db)
        result = onboarding.finish(db, _user(LEARNER), OnboardingAnswers(name="Mo", phase="high", goal="job"))
        phases = _phases(db, LEARNER)
        assert [(phase["id"], phase["title"]) for phase in phases] == [(result["phase_id"], "High school")]
        assert [{k: v for k, v in a.items() if k != "experience_uuid"} for a in phases[0]["activities"]] == [{"kind": "learning", "level": "high"}]
        assert db.get(User, LEARNER).preferred_name == "Mo"


def test_ch05_goal_choices_fit_the_phase_four_to_six_plus_not_sure():
    for key, phase in onboarding.PHASES.items():
        assert 4 <= len(phase["goals"]) <= 6, key
        assert phase["not_sure"] in onboarding.PLANS
    assert onboarding.resolve(OnboardingAnswers(phase="middle", goal="not_sure"))["plan"] == "a"
    assert onboarding.resolve(OnboardingAnswers(phase="college", goal="not_sure"))["plan"] == "k"


@pytest.mark.parametrize(("phase", "typed", "plan"), [
    ("high", "honestly I just want to make money this summer", "i"),
    ("high", "get into a good college", "g"),
    ("college", "I need an internship", "l"),
    ("working", "I want to switch careers", "m"),
    ("working", "save up and pay off my credit card debt", "o"),
    (None, "take a gap year and travel", "p"),
    ("middle", "zxqv", "a"),  # nothing close: the phase's Not sure yet plan
])
def test_ch05_a_typed_goal_is_matched_to_the_closest_starter_plan(phase, typed, plan):
    assert onboarding.resolve(OnboardingAnswers(phase=phase, goal_text=typed))["plan"] == plan


def test_ch06_onboarding_ends_on_the_starter_plan_placed_in_the_new_phase_showing_its_first_stage():
    with _session() as db:
        _all_starters(db)
        result = onboarding.finish(db, _user(LEARNER), OnboardingAnswers(name="Maya", phase="high", goal_text="honestly I just want to make money this summer"))
        goal = db.exec(select(Goal).where(Goal.goal_uuid == result["goal_uuid"])).one()
        assert goal.subject_user_id == LEARNER and goal.title == "Get a job"  # a typed goal takes the plan's title
        picked = onboarding.finish(db, _user(OTHER), OnboardingAnswers(phase="working", goal="better_job"))
        assert db.exec(select(Goal).where(Goal.goal_uuid == picked["goal_uuid"])).one().title == "Find a better job"  # a choice keeps its wording
        assert goal.org_id is None and goal.status == "active"
        assert _phases(db, LEARNER)[0]["goals"] == [goal.goal_uuid]
        preview = result["plan_preview"]
        assert preview["template_uuid"] == "starter_plan_i" and preview["stage"]["title"] == "Look around"
        assert [step["title"] for step in preview["stage"]["steps"]] == ["Pathway profiler", "Save three careers"] and preview["more_stages"] == 1


def test_ch07_a_learner_who_skips_every_question_still_finishes_on_a_starter_plan():
    with _session() as db:
        _all_starters(db)
        result = onboarding.finish(db, _user(LEARNER), OnboardingAnswers())
        assert result["goal_uuid"] and result["plan_preview"]["template_uuid"] == "starter_plan_f"


def test_ch08_skipped_questions_use_the_defaults():
    with _session() as db:
        _all_starters(db)
        before = db.get(User, LEARNER).preferred_name
        onboarding.finish(db, _user(LEARNER), OnboardingAnswers())
        assert db.get(User, LEARNER).preferred_name == before  # the name on their account
        assert [phase["title"] for phase in _phases(db, LEARNER)] == ["Getting started"]
        # A skipped goal uses the Not sure yet plan for their phase; a general one when the phase was skipped too.
        assert onboarding.resolve(OnboardingAnswers(phase="college"))["plan"] == "k"
        assert onboarding.resolve(OnboardingAnswers(phase="middle"))["plan"] == "a"
        assert onboarding.resolve(OnboardingAnswers())["plan"] == onboarding.GENERAL_PLAN


def test_ch09_coach_calls_the_learner_by_the_name_they_go_by_and_follows_a_change():
    from src.services.hub_advisor import AdvisorMessage
    from src.services.coach import learner

    with _session() as db:
        _all_starters(db)
        onboarding.finish(db, _user(LEARNER), OnboardingAnswers(name="Mo Arner", phase="working"))
        messages = [AdvisorMessage(role="user", content="Hi")]
        assert '"Mo"' in learner.with_learner_name(messages, db, LEARNER)[-1].content
        user = db.get(User, LEARNER)
        user.preferred_name = "Moana"
        db.add(user)
        db.commit()
        grounded = learner.with_learner_name(messages, db, LEARNER)[-1].content
        assert '"Moana"' in grounded and '"Mo"' not in grounded


def test_gs1_onboarding_runs_once():
    with _session() as db:
        _all_starters(db)
        onboarding.finish(db, _user(LEARNER), OnboardingAnswers(phase="high"))
        with pytest.raises(HTTPException) as again:
            onboarding.finish(db, _user(LEARNER), OnboardingAnswers(phase="working"))
        assert again.value.status_code == 409
        assert len(db.exec(select(Goal).where(Goal.subject_user_id == LEARNER)).all()) == 1


def test_gs1_an_unpublished_starter_plan_lands_the_learner_on_the_phase_with_no_plan():
    with _session() as db:
        _starter(db, "f", publish=False)
        result = onboarding.finish(db, _user(LEARNER), OnboardingAnswers())
        assert result["goal_uuid"] is None and result["plan_preview"] is None
        assert [phase["title"] for phase in _phases(db, LEARNER)] == ["Getting started"]


def test_gs1_starter_plans_come_only_from_the_platform_organization():
    from src.db.goals import GoalTemplate
    from src.db.organizations import Organization

    with _session() as db:
        _starter(db, "f")
        db.add(Organization(id=2, org_uuid="org_2", name="School", slug="school", email="s@example.com", creation_date="", update_date=""))
        template = db.exec(select(GoalTemplate).where(GoalTemplate.template_uuid == "starter_plan_f")).one()
        template.org_id = 2  # another organization's plan with the same uuid is never used
        db.add(template)
        db.commit()
        assert onboarding.finish(db, _user(OTHER), OnboardingAnswers())["goal_uuid"] is None


def test_gs1_finishing_onboarding_needs_the_signed_in_learner():
    from src.core.events.database import get_db_session
    from src.routers import onboarding as onboarding_router

    with _session() as db:
        _all_starters(db)
        app = FastAPI()
        app.include_router(onboarding_router.router, prefix="/onboarding")
        app.dependency_overrides[get_db_session] = lambda: db
        with TestClient(app) as client:
            assert client.post("/onboarding/coach/finish", json={"phase": "high"}).status_code == 401
            assert client.post("/onboarding/coach/preview", json={"phase": "high"}).status_code == 401
            assert client.get("/onboarding/coach/choices").status_code == 200
        assert _phases(db, LEARNER) == [] and db.exec(select(Goal)).all() == []


def test_gs1_onboarding_issues_the_real_starter_plans_once_published():
    """C-6 seeds the 16 starter plans as drafts; onboarding picks each one up once it is published."""
    from src.db.goals import GoalTemplate
    from src.services.goals import starter_plans, templates

    with _session() as db:
        starter_plans.sync_starter_plans(db)
        real = {plan["letter"]: plan["document"]["template"]["title"] for plan in starter_plans.plans()}
        assert real == onboarding.PLANS  # the titles onboarding names are the plans C-6 ships
        assert onboarding.plan_preview(db, "i") is None  # still a draft: the fallback applies
        for letter in onboarding.PLANS:
            templates.publish(db, _user(ADMIN), 1, starter_plans.template_uuid(letter), "First")
        result = onboarding.finish(db, _user(LEARNER), OnboardingAnswers(phase="working", goal_text="I want to get a job"))
        assert result["plan_preview"]["template_uuid"] == "starter_plan_i" and result["plan_preview"]["stage"]["steps"]
        goal = db.exec(select(Goal).where(Goal.goal_uuid == result["goal_uuid"])).one()
        assert goal.title == real["i"] and db.exec(select(GoalTemplate).where(GoalTemplate.id == goal.template_id)).one().template_uuid == "starter_plan_i"
