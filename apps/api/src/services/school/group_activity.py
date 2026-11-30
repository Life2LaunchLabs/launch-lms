"""TH-4 group step updates (CN-95, DEV-267): what the group's learners and staff did on each step of an assignment,
gathered into dated lines that give a count and the names behind it ("6 learners turned it in · 8:02–9:44 AM")."""

from __future__ import annotations

from datetime import datetime

from sqlmodel import Session, col, select

from src.db.goal_sharing import PlanActivity
from src.db.goals import Goal, GoalAssignment, GoalStep
from src.services.connect import people
from src.services.connect.progress import GATHER_WINDOW, _event

# What learners do on a step, gathered across the group; what staff do is gathered per staff member.
LEARNER_EVENTS = ("finished", "turned_in")


def _at(value: str) -> datetime | None:
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")) if value else None
    except ValueError:
        return None


def step_lines(db: Session, run: GoalAssignment) -> dict[str, list[dict]]:
    """Each step's updates by its template key, oldest first. A line is one kind of update, by learners or by one staff
    member, with no gap of more than a few hours between them; a learner shows once per line, at their newest."""
    goals = {int(goal.id): goal for goal in db.exec(select(Goal).where(Goal.assignment_id == run.id)).all()}  # type: ignore[arg-type]
    if not goals:
        return {}
    keys = {step.step_uuid: step.template_key for step in db.exec(select(GoalStep).where(col(GoalStep.goal_id).in_(list(goals)))).all() if step.template_key}
    rows = db.exec(select(PlanActivity).where(col(PlanActivity.goal_id).in_(list(goals)), PlanActivity.action == "step.status").order_by(col(PlanActivity.creation_date), col(PlanActivity.id))).all()
    lines: dict[str, list[dict]] = {}
    open_lines: dict[tuple[str, str, int | None], dict] = {}
    for row in rows:
        goal = goals[int(row.goal_id)]
        payload = row.payload or {}
        key = keys.get(str(payload.get("step_uuid") or ""))
        event = _event(goal, row.actor_user_id, str(payload.get("from") or ""), str(payload.get("to") or ""))
        when = _at(row.creation_date)
        if not key or not event or when is None or not goal.subject_user_id:
            continue
        by = None if event in LEARNER_EVENTS else row.actor_user_id
        slot = (key, event, by)
        line = open_lines.get(slot)
        if not line or when - line["_last"] > GATHER_WINDOW or lines[key][-1] is not line:
            line = {"event": event, "by": by, "first_at": row.creation_date, "last_at": row.creation_date, "learners": [], "_last": when}
            lines.setdefault(key, []).append(line)
            open_lines[slot] = line
        learner = int(goal.subject_user_id)
        if learner in line["learners"]:
            line["learners"].remove(learner)
        line["learners"].append(learner)
        line["last_at"], line["_last"] = row.creation_date, when
    names: dict[int, dict | None] = {}

    def person(user_id: int) -> dict | None:
        if user_id not in names:
            names[user_id] = people.person(db, user_id)
        return names[user_id]

    return {key: [{"event": line["event"], "first_at": line["first_at"], "last_at": line["last_at"], "count": len(line["learners"]),
                   "by": person(line["by"]) if line["by"] else None,
                   "learners": [found for found in (person(user_id) for user_id in line["learners"]) if found]} for line in items]
            for key, items in lines.items()}
