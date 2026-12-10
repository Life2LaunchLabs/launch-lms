"""A built-in activity step the learner already has a result for (PN-79): the step shows that result and offers Keep it,
which completes the step, or Take it again, which plays the activity as usual.

The result is the learner's own portfolio result from that built-in (the pathway profiler, the interest quiz or the
picture sort), wherever they took it: from the portfolio or another plan's step."""

from __future__ import annotations

from fastapi import HTTPException
from sqlmodel import Session, select

from src.db.goals import DONE_STEP_STATUSES, CompletionMethod, Goal, GoalStep, StepStatus
from src.db.learning import LearningActivity
from src.db.portfolio import Portfolio
from src.db.portfolio_records import PortfolioResult
from src.db.users import PublicUser
from src.services import interest_quiz, pathway_profiler, picture_sort
from src.services.learning.builtin_activities import PATHWAY, QUIZ, key_of
from src.services.portfolio_results import result_dto

# Which portfolio result each built-in writes.
SOURCES = {
    PATHWAY: (pathway_profiler.SOURCE, pathway_profiler.REFERENCE),
    QUIZ: (interest_quiz.SOURCE, interest_quiz.REFERENCE),
    "picture_sort": (picture_sort.SOURCE, picture_sort.REFERENCE),
}


def _value(item) -> str:
    return getattr(item, "value", item)


def existing(db: Session, user_id: int | None, key: str | None) -> PortfolioResult | None:
    """The learner's saved result from this built-in, or None."""
    if not user_id or key not in SOURCES:
        return None
    source, reference = SOURCES[key]
    return db.exec(select(PortfolioResult).join(Portfolio, Portfolio.id == PortfolioResult.portfolio_id)
                   .where(Portfolio.user_id == user_id, PortfolioResult.source == source, PortfolioResult.source_reference == reference)).first()


def attach(db: Session, goal: Goal, steps: list[GoalStep], views: dict[int, dict], viewer_id: int) -> None:
    """``reference.kept_result`` ({kind, result}, the shape the result card takes) on each open built-in step, for the
    learner the goal is for. Nobody else sees it here: it's the learner's choice to make, and their portfolio's to show."""
    if viewer_id != goal.subject_user_id:
        return
    ids = {step.activity_id for step in steps if step.type == "activity" and step.activity_id}
    if not ids:
        return
    keys = {row.id: key_of(row) for row in db.exec(select(LearningActivity).where(LearningActivity.id.in_(ids))).all()}  # type: ignore[union-attr]
    for step in steps:
        key = keys.get(step.activity_id)
        view = views.get(int(step.id))  # type: ignore[arg-type]
        if not key or not view or not view.get("reference") or view.get("status") in DONE_STEP_STATUSES:
            continue
        row = existing(db, goal.subject_user_id, key)
        if row is not None:
            view["reference"]["builtin"] = key
            view["reference"]["kept_result"] = {"kind": row.kind, "result": result_dto(row)}


def keep(db: Session, current_user: PublicUser, goal_uuid: str, step_uuid: str) -> dict:
    """Keep it: the learner's saved result stands for this step, which completes it. Only the learner the goal is for,
    on an open built-in step, with a result to keep."""
    from src.services.goals import access, completion
    from src.services.goals.goals import _require_open, goal_dict, step_or_404

    goal = access.goal_or_404(db, goal_uuid)
    access.require(db, goal, current_user.id, "update_progress")
    if goal.subject_user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the person this goal is for can keep their result")
    step = step_or_404(db, goal, step_uuid)
    activity = db.get(LearningActivity, step.activity_id) if step.type == "activity" and step.activity_id else None
    key = key_of(activity)
    if not key:
        raise HTTPException(status_code=422, detail="This step isn't a built-in activity")
    if _value(completion.progress_view(db, step).status) in DONE_STEP_STATUSES:
        raise HTTPException(status_code=409, detail="This step is already done")
    _require_open(db, goal, step)
    if existing(db, current_user.id, key) is None:
        raise HTTPException(status_code=409, detail="There's no result to keep yet")
    completion.set_status(db, goal, step, StepStatus.COMPLETED, actor_user_id=current_user.id, method=CompletionMethod.AUTO)
    db.refresh(goal)
    return goal_dict(db, goal, current_user.id)
