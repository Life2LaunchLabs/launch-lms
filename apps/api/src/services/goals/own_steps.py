"""Learners' own steps on their own goals (PN-20).

On a goal of their own, a learner adds steps to any stage and edits or deletes the steps they
made. A step someone else added to it (a mentor helping with the goal) is theirs to change, not
the learner's, and the other way round. Steps added before the goal recorded who added them, and
everything on goals that aren't personal, follow the goal's permissions alone.
"""

from __future__ import annotations

from fastapi import HTTPException

from src.db.goals import Goal, GoalOwnership, GoalStep


def _personal(goal: Goal) -> bool:
    return getattr(goal.ownership, "value", goal.ownership) == GoalOwnership.PERSONAL.value


def made_by_someone_else(goal: Goal, step: GoalStep, user_id: int) -> bool:
    """On a personal goal: a step that came with a plan, or one another person added."""
    if not _personal(goal):
        return False
    return bool(step.template_key) or step.added_by_user_id not in (None, user_id)


def require_changeable(goal: Goal, step: GoalStep, user_id: int) -> None:
    if made_by_someone_else(goal, step, user_id):
        raise HTTPException(status_code=403, detail="Someone else added this step, so only they can change or delete it")


def attach(goal: Goal, steps: list[GoalStep], views: dict[int, dict], granted: set[str], user_id: int) -> None:
    """Each step says whether the viewer can rewrite or delete it, so the path offers only what works."""
    structure = "edit_structure" in granted
    for step in steps:
        views[int(step.id)]["can_change"] = structure and not made_by_someone_else(goal, step, user_id)  # type: ignore[arg-type]
