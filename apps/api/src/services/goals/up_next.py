"""What a goal row says comes next (PN-02), for the goal list, the plan switcher and Coach.

A step staff sent back comes first, the same as on the goal page; else the first step still on the learner, in goal
order. Done steps and steps handed in and waiting on review are past the learner, so neither is next (DEV-208).
"""

from __future__ import annotations

from sqlmodel import Session, select

from src.db.goals import DONE_STEP_STATUSES, GoalStage, GoalStep, StepProgress, StepStatus
from src.services.goals.availability import ordered_steps


def next_steps(db: Session, goal_ids: list[int]) -> dict[int, str]:
    """Each goal's up-next step title, by goal id; goals with nothing left on the learner are left out."""
    if not goal_ids:
        return {}
    steps = db.exec(select(GoalStep).where(GoalStep.goal_id.in_(goal_ids))).all()  # type: ignore[union-attr]
    if not steps:
        return {}
    stages = db.exec(select(GoalStage).where(GoalStage.goal_id.in_(goal_ids))).all()  # type: ignore[union-attr]
    status = {int(step_id): str(value) for step_id, value in db.exec(select(StepProgress.step_id, StepProgress.status).where(  # type: ignore[call-overload]
        StepProgress.step_id.in_([step.id for step in steps]),  # type: ignore[union-attr]
    )).all()}
    past = {*DONE_STEP_STATUSES, StepStatus.SUBMITTED.value}
    result: dict[int, str] = {}
    for goal_id in goal_ids:
        ordered = ordered_steps([stage for stage in stages if stage.goal_id == goal_id], [step for step in steps if step.goal_id == goal_id])
        sent_back = next((step for step in ordered if status.get(int(step.id)) == StepStatus.CHANGES_REQUESTED.value), None)  # type: ignore[arg-type]
        upcoming = sent_back or next((step for step in ordered if status.get(int(step.id)) not in past), None)  # type: ignore[arg-type]
        if upcoming:
            result[goal_id] = upcoming.title
    return result
