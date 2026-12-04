"""Complete… steps on the learner's phase (PB-39, PN-74, PN-75): this phase's budget set up, at least a
number of resources saved to it, or the next phase added to the roadmap.

The step belongs to the phase its goal sits in on the learner's life plan; a goal in no phase follows the
current one. The app checks it whenever the life plan, the phase's saved resources or the goal itself is
looked at or changed, and completes it only when what it asks for is there (PN-74): coming back to the goal
does nothing on its own, and the learner can't mark it done (``Complete.learner_can_complete``).
"""

from __future__ import annotations

from datetime import datetime, timezone

from sqlmodel import Session, select

from src.db.goals import DONE_STEP_STATUSES, Goal, GoalStatus, GoalStep, StepProgress, StepStatus
from src.db.life_plans import LifePlan
from src.db.resources import UserSavedResource, UserSavedResourceChannel

COUNTED = {"resources"}


def _value(item) -> str:
    return str(getattr(item, "value", item) or "")


def _phases(db: Session, user_id: int) -> list[dict]:
    plan = db.exec(select(LifePlan).where(LifePlan.user_id == user_id)).first()
    return [phase for phase in ((plan.document if plan else None) or {}).get("phases") or [] if isinstance(phase, dict) and phase.get("id")]


def phase_of(db: Session, goal: Goal) -> dict | None:
    """The phase the goal sits in, or the current phase for a goal in none."""
    if not goal.subject_user_id:
        return None
    phases = _phases(db, int(goal.subject_user_id))
    placed = next((phase for phase in phases if goal.goal_uuid in (phase.get("goals") or [])), None)
    if placed:
        return placed
    from src.services.life_plans.plans import headed

    now = (headed(db, int(goal.subject_user_id)) or {}).get("now")
    if now:
        return next((phase for phase in phases if phase["id"] == now.get("id")), None)
    real = [phase for phase in phases if not phase.get("pass") and not phase.get("idea")]
    return real[0] if real else None


def _next_phase(phases: list[dict], phase_id: str) -> bool:
    """A real phase comes after this one, straight or past a skip."""
    after = {phase_id}
    skips = {phase["id"] for phase in phases if phase.get("pass")}
    for _ in range(len(phases)):
        reached = {phase["id"] for phase in phases if phase["id"] in skips and after & set(phase.get("after") or [])}
        if reached <= after:
            break
        after |= reached
    return any(not phase.get("pass") and not phase.get("idea") and after & set(phase.get("after") or []) for phase in phases)


def _saved(db: Session, user_id: int, phase_id: str, since: str | None) -> int:
    from src.services.recommend.lists import phase_list

    channel = phase_list(db, user_id, phase_id)
    if channel is None:
        return 0
    statement = (select(UserSavedResourceChannel.creation_date)
                 .join(UserSavedResource, UserSavedResource.id == UserSavedResourceChannel.saved_resource_id)
                 .where(UserSavedResourceChannel.user_channel_id == channel.id, UserSavedResource.user_id == user_id))
    dates = db.exec(statement).all()
    return sum(1 for date in dates if not since or added_since(date, since))


def _moment(value) -> datetime | None:
    """A stored time as a moment: dates are kept in more than one shape ("2026-12-04 15:17:34", "…T15:15:02+00:00")."""
    if isinstance(value, datetime):
        moment = value
    else:
        try:
            moment = datetime.fromisoformat(str(value or "").strip().replace("Z", "+00:00"))
        except ValueError:
            return None
    return moment if moment.tzinfo else moment.replace(tzinfo=timezone.utc)


def added_since(added, since) -> bool:
    """Whether something was added at or after the step opened (PB-38). No opening time means everything counts."""
    opened = _moment(since)
    if opened is None:
        return True
    moment = _moment(added)
    return moment is not None and moment >= opened


def _opened(goal: Goal, progress: StepProgress | None) -> str:
    """When the step opened, for counting only new things: its stored progress row's start, else the goal's. A row
    made up for reading (not stored yet) is stamped now, so it doesn't count."""
    stored = progress is not None and progress.id is not None and progress.creation_date
    return str((progress.creation_date if stored else None) or goal.creation_date or "")


def evaluate(db: Session, goal: Goal, step: GoalStep, progress: StepProgress | None) -> dict | None:
    """What a phase step has: the phase, how many it needs and has, and whether it's met."""
    config = step.config or {}
    if step.type != "complete" or config.get("kind") != "phase" or not goal.subject_user_id:
        return None
    target = config.get("target")
    phase = phase_of(db, goal)
    needed = max(1, int(config.get("count") or 1)) if target in COUNTED else 1
    have = 0
    if phase:
        if target == "budget":
            have = 1 if phase.get("lines") else 0
        elif target == "next_phase":
            have = 1 if _next_phase(_phases(db, int(goal.subject_user_id)), phase["id"]) else 0
        elif target == "resources":
            have = _saved(db, int(goal.subject_user_id), phase["id"], _opened(goal, progress) if config.get("only_new") else None)
    return {"target": target, "phase_id": phase["id"] if phase else None, "phase_title": (phase or {}).get("title") or "",
            "needed": needed, "have": min(have, needed), "met": bool(phase) and have >= needed}


def check_goal(db: Session, goal: Goal) -> None:
    """Complete the goal's phase steps whose phase has what they ask for."""
    from src.services.goals import completion

    if not goal.subject_user_id or _value(goal.status) != GoalStatus.ACTIVE.value:
        return
    for step in db.exec(select(GoalStep).where(GoalStep.goal_id == goal.id, GoalStep.type == "complete")).all():
        if (step.config or {}).get("kind") != "phase":
            continue
        progress = completion.progress_view(db, step)
        if _value(progress.status) in DONE_STEP_STATUSES:
            continue
        state = evaluate(db, goal, step, progress if progress.id else None)
        if state and state["met"]:
            completion._auto(db, step, StepStatus.COMPLETED)


def check_on_arrival(db: Session, goal: Goal) -> None:
    """Opening a goal: steps whose portfolio items or phase are already there finish when the learner gets to them."""
    from src.services.goals import portfolio_steps

    portfolio_steps.check_goal(db, goal)
    check_goal(db, goal)


def check_learner(db: Session, user_id: int) -> None:
    """After the learner's life plan or a phase's saved resources change."""
    for goal in db.exec(select(Goal).where(Goal.subject_user_id == user_id, Goal.status == GoalStatus.ACTIVE)).all():
        check_goal(db, goal)


def attach(db: Session, goal: Goal, steps: list[GoalStep], progress: dict[int, StepProgress], views: dict[int, dict]) -> None:
    """Add a phase step's progress and where to do it to its view, as ``reference`` (PB-37)."""
    for step in steps:
        state = evaluate(db, goal, step, progress.get(int(step.id)))  # type: ignore[arg-type]
        if state:
            state.pop("met")
            views[int(step.id)]["reference"] = state  # type: ignore[arg-type]
