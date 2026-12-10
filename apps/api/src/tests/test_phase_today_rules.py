"""DEV-353 phase page Today list and Tools (PL-2), named after the acceptance checks each test proves."""

from datetime import date, datetime, timedelta

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import SQLModel, select

from src.core.events.database import get_db_session
from src.db.goals import GoalStep, StepProgress
from src.db.life_plans import LifePlan
from src.routers import life_plans as router
from src.security.auth import get_current_user
from src.services.goals import phase_page
from src.services.life_plans import plans as plan_service
from src.tests import test_goals as goal_tests
from src.tests.test_goals import ADMIN, LEARNER, NOW, OTHER, _user
from src.tests.test_phase_page import _goal
from src.tests.test_threshold_rules import _share_phases
from src.tests.test_portfolio_people import _session as _people_session

TODAY = date(2026, 12, 2)


def _finish(db, goal, title: str, at: datetime) -> None:
    step = db.exec(select(GoalStep).where(GoalStep.goal_id == goal.id, GoalStep.title == title)).one()
    db.add(StepProgress(progress_uuid=f"progress_{step.id}", step_id=step.id, status="completed", completed_at=at, creation_date=NOW, update_date=NOW))
    db.commit()


def test_finishing_a_step_moves_it_into_done_today_and_counts_toward_x_of_y_done():
    with goal_tests._session() as db:
        goal = _goal(db, "Driver's license", "Permit photo", "Practice hours", "Book the test")
        _finish(db, goal, "Permit photo", datetime(2026, 12, 2, 9, 30))
        _finish(db, goal, "Practice hours", datetime(2026, 12, 1, 18, 0))  # yesterday: not today's
        row = phase_page.phase_goals(db, _user(LEARNER), TODAY)[0]
        assert [step["title"] for step in row["done_today"]] == ["Permit photo"]
        # The finished step is no longer one to do.
        assert "Permit photo" not in [step["title"] for step in row["steps"]]


def test_done_today_is_the_learners_day_not_the_servers():
    with goal_tests._session() as db:
        goal = _goal(db, "Summer job", "Finish your resume", "Practice an interview")
        # Finished at 01:00 on the server's clock; eight hours behind, that was still yesterday evening for the learner.
        _finish(db, goal, "Finish your resume", datetime(2026, 12, 3, 1, 0))
        row = phase_page.phase_goals(db, _user(LEARNER), TODAY, timedelta(hours=-8))[0]
        assert [step["title"] for step in row["done_today"]] == ["Finish your resume"]
        assert phase_page.phase_goals(db, _user(LEARNER), TODAY)[0]["done_today"] == []


def test_the_learners_day_comes_from_the_browser_offset_and_a_wild_one_is_ignored():
    _, offset = phase_page.learner_today(None)
    assert offset == timedelta(0)
    assert phase_page.learner_today(99_999) == (date.today(), timedelta(0))
    day, offset = phase_page.learner_today(480)  # Pacific: eight hours behind UTC
    assert abs((datetime.now() + offset).date() - day) == timedelta(0)


# The Notes tool keeps the learner's notes on the phase.

PHASES = [{"id": "senior", "title": "Senior year", "months": 10, "lines": [], "notes": [{"id": "n1", "text": "Ask about the pool job before May.", "at": "2026-12-01"}]}]


def _plan_session():
    original = goal_tests.create_engine
    goal_tests.create_engine = lambda url, **kwargs: original(url, poolclass=StaticPool, **kwargs)
    try:
        db = _people_session()
    finally:
        goal_tests.create_engine = original
    from src.db.portfolio import Portfolio, TimelineEntry

    SQLModel.metadata.create_all(db.get_bind(), tables=[LifePlan.__table__, Portfolio.__table__, TimelineEntry.__table__])  # type: ignore[attr-defined]
    return db


def _api(db, user_id: int) -> TestClient:
    app = FastAPI()
    app.include_router(router.router, prefix="/life")
    app.dependency_overrides[get_db_session] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: _user(user_id)
    return TestClient(app)


def test_notes_tile_shows_the_learners_notes_kept_on_the_phase():
    with _plan_session() as db:
        me = _api(db, LEARNER)
        saved = me.put("/life/plan", json={"document": {"start": "2026-09", "phases": PHASES}})
        assert saved.status_code == 200
        phase = me.get("/life/plan").json()["plan"]["document"]["phases"][0]
        assert [note["text"] for note in phase["notes"]] == ["Ask about the pool job before May."]
        # A note is short and has words in it.
        too_long = [{**PHASES[0], "notes": [{"id": "n2", "text": "x" * 501}]}]
        assert me.put("/life/plan", json={"document": {"start": "2026-09", "phases": too_long}}).status_code == 422
        blank = [{**PHASES[0], "notes": [{"id": "n2", "text": ""}]}]
        assert me.put("/life/plan", json={"document": {"start": "2026-09", "phases": blank}}).status_code == 422


def test_notes_never_reach_someone_the_learner_shares_their_plans_with_or_staff():
    with _plan_session() as db:
        assert _api(db, LEARNER).put("/life/plan", json={"document": {"start": "2026-09", "phases": PHASES}}).status_code == 200
        # Staff of the learner's organization get nothing at all.
        assert _api(db, ADMIN).get(f"/life/shared/{_user(LEARNER).user_uuid}").status_code == 404
        # Someone the learner shares plans with sees the phase, but not its notes.
        _share_phases(db)
        shared = _api(db, OTHER).get(f"/life/shared/{_user(LEARNER).user_uuid}")
        assert shared.status_code == 200
        phase = shared.json()["plan"]["document"]["phases"][0]
        assert phase["title"] == "Senior year" and "notes" not in phase
        assert "pool job" not in shared.text
        # The learner's own copy still has them.
        assert plan_service.get_plan(db, _user(LEARNER))["document"]["phases"][0]["notes"]
