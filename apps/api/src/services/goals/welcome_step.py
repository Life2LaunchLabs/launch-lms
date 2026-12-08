"""The Welcome step (GS-1): the first step of every starter plan, done by playing Welcome outside the plan.

Welcome is played once, right after sign-up (coach/welcome.py), before there is a plan. A plan that opens with the
Welcome step shows it already done for a learner who has a first phase, whenever the plan is given to them; and a
learner given such a plan before they were welcomed has it done the moment they finish Welcome.
"""

from __future__ import annotations

from sqlmodel import Session, select

from src.db.goals import Goal, GoalStatus, GoalStep

BUILTIN = "welcome"


def is_welcome(step: GoalStep) -> bool:
    return step.type == "activity" and (step.config or {}).get("builtin") == BUILTIN


def _finish(db: Session, steps) -> None:
    from src.services.goals.completion import complete_automatically

    for step in steps:
        if is_welcome(step):
            complete_automatically(db, step)


def on_goal_issued(db: Session, goal: Goal) -> None:
    """A plan given to someone already welcomed starts with its Welcome step done."""
    from src.services.coach.welcome import has_first_phase

    if not goal.subject_user_id or not has_first_phase(db, goal.subject_user_id):
        return
    _finish(db, db.exec(select(GoalStep).where(GoalStep.goal_id == goal.id, GoalStep.type == "activity")).all())


def on_welcomed(db: Session, user_id: int) -> None:
    """Welcome finished: the Welcome step is done on every active plan of theirs that has one."""
    db.flush()
    _finish(db, db.exec(
        select(GoalStep).join(Goal, Goal.id == GoalStep.goal_id)
        .where(GoalStep.type == "activity", Goal.subject_user_id == user_id, Goal.status == GoalStatus.ACTIVE)
    ).all())
