"""The phase page's goals (PL-2, PH-03 to PH-08): each of the learner's goals with the steps that need them.

Under each goal are at most three steps: sent back or overdue first, then due this week, soonest first. When
none is due, the goal's next step stands in. Each step says why it's there. Goals with a step that needs
attention come first, then the one with the soonest due step, then the one worked on most recently. The web
files the goals into phases (a goal in no phase sits in the current one) and keeps finished goals apart.

The phase page's Today list (DEV-353) is compiled from these steps across the learner's goals; each goal also
carries the steps finished today, so the list can count "x of y done" and fold them into "done today".
"""

from __future__ import annotations

from datetime import date, datetime, timedelta

from sqlmodel import Session, select

from src.db.goals import Goal, GoalOwnership, GoalStatus, StepStatus
from src.db.organizations import Organization
from src.db.users import PublicUser
from src.services.goals.home_week import Entry, goal_entries, week_start_of

SHOWN = 3
SENT_BACK = StepStatus.CHANGES_REQUESTED.value


def _value(item) -> str:
    return str(getattr(item, "value", item) or "")


def _reason(entry: Entry, today: date) -> str:
    if entry.status == SENT_BACK:
        return "sent_back"
    if entry.due and entry.due < today:
        return "overdue"
    return "due" if entry.due else "next"


def _step(entry: Entry, reason: str) -> dict:
    progress = entry.progress
    return {
        "step_uuid": entry.uuid, "type": entry.step.type, "title": entry.step.title, "reason": reason,
        "due_date": entry.due.isoformat() if entry.due else None,
        # Why it came back, in the reviewer's words (PH-06).
        "note": (progress.reviewer_note or "")[:200] if progress and reason == "sent_back" else "",
    }


def needing(entries: list[Entry], today: date) -> tuple[list[dict], int]:
    """The steps shown under a goal (PH-05), and how many more are due this week."""
    week_end = week_start_of(today) + timedelta(days=6)
    open_ = [entry for entry in entries if not entry.done and not entry.waiting and not entry.lock["locked"]]
    urgent = [entry for entry in open_ if entry.status == SENT_BACK or (entry.due and entry.due < today)]
    this_week = [entry for entry in open_ if entry not in urgent and entry.due and today <= entry.due <= week_end]
    urgent.sort(key=lambda entry: (entry.status != SENT_BACK, entry.due or date.max))
    this_week.sort(key=lambda entry: entry.due or date.max)
    due = urgent + this_week
    if not due:
        upcoming = next((entry for entry in open_), None)
        return ([_step(upcoming, "next")] if upcoming else []), 0
    shown = due[:SHOWN]
    return [_step(entry, _reason(entry, today)) for entry in shown], len(due) - len(shown)


def done_today(entries: list[Entry], today: date, offset: timedelta = timedelta(0)) -> list[dict]:
    """The goal's steps finished today, for the Today list's count and its "done today" row (DEV-353). `offset` is
    the learner's clock minus the server's, so "today" is the learner's day."""
    def finished_on(entry: Entry) -> date | None:
        at = entry.progress.completed_at if entry.progress else None
        return (at + offset).date() if isinstance(at, datetime) else entry.completed_on
    return [{"step_uuid": entry.uuid, "type": entry.step.type, "title": entry.step.title} for entry in entries if entry.done and finished_on(entry) == today]


def _worked_on(goal: Goal, entries: list[Entry]) -> str:
    return max([goal.update_date or ""] + [entry.progress.update_date or "" for entry in entries if entry.progress])


def learner_today(offset_minutes: int | None) -> tuple[date, timedelta]:
    """The learner's date and how far their clock is from the server's, from the minutes they are behind UTC (the
    browser's getTimezoneOffset). Without it, the server's own day."""
    if offset_minutes is None or abs(offset_minutes) > 14 * 60:
        return date.today(), timedelta(0)
    server = datetime.now().astimezone().utcoffset() or timedelta(0)
    offset = -timedelta(minutes=offset_minutes) - server
    return (datetime.now() + offset).date(), offset


def phase_goals(db: Session, current_user: PublicUser, today: date | None = None, offset: timedelta = timedelta(0)) -> list[dict]:
    """The learner's open goals with their steps, in phase-page order (PH-08)."""
    today = today or date.today()
    goals = db.exec(select(Goal).where(Goal.subject_user_id == current_user.id, Goal.status == GoalStatus.ACTIVE.value)).all()
    by_goal = goal_entries(db, list(goals), today)
    rows = []
    for goal in goals:
        entries = by_goal.get(int(goal.id), [])  # type: ignore[arg-type]
        steps, more = needing(entries, today)
        org = db.get(Organization, goal.org_id) if goal.org_id and _value(goal.ownership) == GoalOwnership.EXTERNAL.value else None
        attention = any(step["reason"] in ("sent_back", "overdue") for step in steps)
        soonest = min((step["due_date"] for step in steps if step["due_date"]), default=None)
        rows.append({
            "goal_uuid": goal.goal_uuid, "title": goal.title, "icon": (goal.details or {}).get("icon"),
            "progress": {"done": sum(entry.done for entry in entries), "total": len(entries)},
            # Who gave it, for a goal from an organization (PH-08).
            "given_by": org.name if org else None,
            "steps": steps, "more_due": more, "done_today": done_today(entries, today, offset), "attention": attention, "_soonest": soonest, "_worked": _worked_on(goal, entries),
        })
    rows.sort(key=lambda row: row["_worked"], reverse=True)
    rows.sort(key=lambda row: (not row["attention"], row["_soonest"] or "9999"))
    for row in rows:
        row.pop("_soonest")
        row.pop("_worked")
    return rows
