"""A plan from an organization, as its learner reads it (PL-8, PN-51, PN-52).

A step sent back carries who sent it back with the note (PN-51), and a step waiting on review says
who is reviewing it (PN-52): the first staff member on the plan who can review it, or else whoever gave the plan. Only
names go out, and only on goals an organization gave the learner.
"""

from __future__ import annotations

from sqlmodel import Session, select

from src.db.goal_sharing import PlanCollaborator
from src.db.goals import Goal, GoalOwnership, GoalStep, StepProgress, StepStatus
from src.db.users import User
from src.services.goals import access
from src.services.users.names import shown_name

REVIEW = "complete_restricted_objectives"


def _value(value) -> str:
    return str(getattr(value, "value", value) or "")


def _name(db: Session, user_id: int | None, cache: dict[int, str | None]) -> str | None:
    if not user_id:
        return None
    if user_id not in cache:
        user = db.get(User, user_id)
        cache[user_id] = shown_name(user) if user else None
    return cache[user_id]


def reviewer_id(db: Session, goal: Goal) -> int | None:
    """Who reviews this learner's work: the first staff member on the plan who can review it, or whoever gave the plan."""
    members = db.exec(select(PlanCollaborator.user_id).where(PlanCollaborator.goal_id == goal.id, PlanCollaborator.active == True).order_by(PlanCollaborator.id)).all()  # type: ignore[arg-type]  # noqa: E712
    for user_id in members:
        if user_id not in {goal.subject_user_id, goal.owner_user_id} and REVIEW in access.capabilities(db, goal, int(user_id)):
            return int(user_id)
    return goal.owner_user_id if goal.owner_user_id != goal.subject_user_id else None


def attach(db: Session, goal: Goal, steps: list[GoalStep], progress: dict[int, StepProgress], views: dict[int, dict]) -> None:
    """Adds ``reviewer`` (who is reviewing a step waiting on review) and ``sent_back_by`` (who sent a step back)."""
    if _value(goal.ownership) != GoalOwnership.EXTERNAL.value:
        return
    names: dict[int, str | None] = {}
    for step in steps:
        row = progress.get(int(step.id))  # type: ignore[arg-type]
        status = _value(row.status) if row else ""
        view = views[int(step.id)]  # type: ignore[arg-type]
        if status == StepStatus.SUBMITTED.value:
            name = _name(db, reviewer_id(db, goal), names)
            view["reviewer"] = {"name": name} if name else None
        elif status == StepStatus.CHANGES_REQUESTED.value and row:
            last = next((item for item in reversed(row.feedback_history or []) if item.get("user_id")), None)
            name = _name(db, last.get("user_id") if last else row.updated_by_user_id, names)
            view["sent_back_by"] = {"name": name} if name else None
