"""The organization a goal came from, as the "From" line over its title."""

from __future__ import annotations

from sqlmodel import Session

from src.db.goals import Goal, GoalOwnership, GoalSource
from src.db.organizations import Organization


def _value(item) -> str:
    return getattr(item, "value", item)


def given_by(db: Session, goal: Goal) -> dict | None:
    """None for a goal the learner made themselves, even one Coach drafted with them (CH-63), though it still belongs
    to an organization; otherwise the organization it came from."""
    if _value(goal.source) == GoalSource.NONE.value and _value(goal.ownership) == GoalOwnership.PERSONAL.value:
        return None
    org = db.get(Organization, goal.org_id) if goal.org_id else None
    return {"id": org.id, "name": org.name, "slug": org.slug} if org else None
