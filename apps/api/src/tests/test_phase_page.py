"""The phase page's goals (PL-2, DEV-291): PH-05, PH-06 and PH-08."""

from datetime import date, timedelta

from sqlmodel import select

from src.db.goals import Goal, GoalStep, StepProgress
from src.services.goals import phase_page
from src.tests.test_goals import LEARNER, NOW, _issue, _published, _session, _user

TODAY = date(2026, 12, 2)  # a Wednesday: the week runs Nov 30 to Dec 6


def _goal(db, title: str, *steps: str):
    template = _published(db, *({"type": "step", "title": step, "config": {"parts": [{"key": "a", "kind": "text", "label": "Answer"}]}} for step in steps))
    goal = _issue(db, template)
    goal.title = title
    db.add(goal)
    db.commit()
    return goal


def _set(db, goal: Goal, title: str, due: date | None = None, status: str | None = None, note: str = "") -> None:
    step = db.exec(select(GoalStep).where(GoalStep.goal_id == goal.id, GoalStep.title == title)).one()
    step.due_date = due
    db.add(step)
    if status:
        db.add(StepProgress(progress_uuid=f"progress_{step.id}", step_id=step.id, status=status, reviewer_note=note, creation_date=NOW, update_date=NOW))
    db.commit()


def _rows(db) -> list[dict]:
    return phase_page.phase_goals(db, _user(LEARNER), TODAY)


def test_ph05_at_most_three_steps_sent_back_or_overdue_first_then_due_this_week_soonest_first():
    with _session() as db:
        goal = _goal(db, "Driver's license", "Permit photo", "Practice hours", "Read the handbook", "Book the test", "Later thing")
        _set(db, goal, "Book the test", TODAY + timedelta(days=1))
        _set(db, goal, "Read the handbook", TODAY + timedelta(days=3))
        _set(db, goal, "Practice hours", TODAY - timedelta(days=2))
        _set(db, goal, "Permit photo", status="changes_requested", note="The photo was blurry")
        _set(db, goal, "Later thing", TODAY + timedelta(days=20))
        row = _rows(db)[0]
        assert [step["title"] for step in row["steps"]] == ["Permit photo", "Practice hours", "Book the test"]
        assert row["more_due"] == 1  # Read the handbook, also due this week


def test_ph05_with_nothing_due_the_goals_next_step_stands_in():
    with _session() as db:
        _goal(db, "Summer job", "Finish your resume", "Practice an interview")
        row = _rows(db)[0]
        assert row["steps"] == [{"step_uuid": row["steps"][0]["step_uuid"], "type": "step", "title": "Finish your resume", "reason": "next", "due_date": None, "note": ""}]
        assert row["more_due"] == 0


def test_ph06_each_step_says_why_it_is_there_and_sent_back_keeps_the_reason():
    with _session() as db:
        goal = _goal(db, "Driver's license", "Permit photo", "Practice hours", "Book the test")
        _set(db, goal, "Permit photo", status="changes_requested", note="The photo was blurry")
        _set(db, goal, "Practice hours", TODAY - timedelta(days=1))
        _set(db, goal, "Book the test", TODAY + timedelta(days=2))
        steps = {step["title"]: step for step in _rows(db)[0]["steps"]}
        assert steps["Permit photo"]["reason"] == "sent_back" and steps["Permit photo"]["note"] == "The photo was blurry"
        assert steps["Practice hours"]["reason"] == "overdue"
        assert steps["Book the test"]["reason"] == "due" and steps["Book the test"]["due_date"] == "2026-12-04"
        assert _rows(db)[0]["attention"] is True


def test_ph08_goals_needing_attention_come_first_then_the_soonest_due_then_the_latest_worked_on():
    with _session() as db:
        calm = _goal(db, "Calm", "Read")
        soon = _goal(db, "Soon", "Call")
        late = _goal(db, "Late", "Fix")
        recent = _goal(db, "Recent", "Write")
        _set(db, soon, "Call", TODAY + timedelta(days=1))
        _set(db, late, "Fix", TODAY - timedelta(days=1))
        calm.update_date, recent.update_date = "2026-11-01T00:00:00", "2026-12-01T00:00:00"
        db.add_all([calm, recent])
        db.commit()
        assert [row["title"] for row in _rows(db)] == ["Late", "Soon", "Recent", "Calm"]


def test_ph08_a_goal_from_an_organization_says_who_gave_it():
    with _session() as db:
        _goal(db, "Junior seminar", "Reflect")
        assert _rows(db)[0]["given_by"] == "Studio"
