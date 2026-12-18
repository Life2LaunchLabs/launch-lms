"""The Coach sandbox's Context picker and readable scenario (DEV-381, CO-10 follow-up).

The picker offers what the sandbox's learner can do: app pages, then Welcome (always, played again on request), Start a
goal (always) and every Coach activity on their plans. Everything is read from and written to the sandbox's private
copy of the learner, as that learner, so no real learner is touched (CO-10 R12).
"""

from __future__ import annotations

from fastapi import HTTPException
from sqlmodel import Session, select

ACTIONS = ("welcome", "start_goal")
MAX_VALUE = 240


def pages() -> list[dict]:
    return [
        {"kind": "page", "key": "home", "title": "Home", "detail": "Their home page", "path": "/"},
        {"kind": "page", "key": "plans", "title": "Plans", "detail": "Their goals and phases", "path": "/plans"},
    ]


def _is_coach_activity(db: Session, step) -> bool:
    from src.db.learning import LearningActivity
    from src.services.coach.activity_script import script_of

    if (step.config or {}).get("coach"):
        return True
    activity = db.get(LearningActivity, step.activity_id) if step.activity_id else None
    return bool(activity and script_of(activity.settings) is not None)


def _done(db: Session, step) -> bool:
    from src.db.goals import DONE_STEP_STATUSES, StepProgress

    progress = db.exec(select(StepProgress).where(StepProgress.step_id == step.id)).first()
    return bool(progress and str(getattr(progress.status, "value", progress.status)) in DONE_STEP_STATUSES)


def activities(db: Session, user_id: int, org_slug: str) -> list[dict]:
    """Welcome and Start a goal, always; then every Coach activity on the learner's active plans."""
    from src.db.goals import Goal, GoalStatus, GoalStep
    from src.services.coach.welcome import has_first_phase
    from src.services.goals.welcome_step import is_welcome

    welcomed = has_first_phase(db, user_id)
    places = [
        {"kind": "activity", "key": "welcome", "action": "welcome", "title": "Welcome", "detail": "Starts every new learner",
         "done": welcomed, "again": "Play again"},
        {"kind": "activity", "key": "start_goal", "action": "start_goal", "title": "Start a goal",
         "detail": "Set up a new personal goal with Coach", "done": False, "again": ""},
    ]
    goals = db.exec(select(Goal).where(Goal.subject_user_id == user_id, Goal.status == GoalStatus.ACTIVE)).all()
    for goal in goals:
        steps = db.exec(select(GoalStep).where(GoalStep.goal_id == goal.id, GoalStep.type == "activity").order_by(GoalStep.position)).all()  # type: ignore[arg-type]
        for step in steps:
            if is_welcome(step) or not _is_coach_activity(db, step):
                continue
            places.append({"kind": "activity", "key": step.step_uuid, "title": step.title, "detail": f"Step in {goal.title}",
                           "path": f"/orgs/{org_slug}/plans/{goal.goal_uuid}/steps/{step.step_uuid}/activity",
                           "done": _done(db, step), "again": "Do it again"})
    return places[:22]


def replay_welcome(db: Session, user_id: int) -> None:
    """Play Welcome again in the copy: forget the welcome thread and the phases it made, so it starts from the top."""
    from sqlalchemy.orm.attributes import flag_modified

    from src.db.life_plans import LifePlan
    from src.db.users import User
    from src.services.coach.welcome import KEY

    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(404, "The demo learner is gone. Reset the session.")
    details = dict(user.details) if isinstance(user.details, dict) else {}
    details.pop(KEY, None)
    user.details = details
    db.add(user)
    for plan in db.exec(select(LifePlan).where(LifePlan.user_id == user_id)).all():
        document = dict(plan.document or {})
        document["phases"] = []
        plan.document = document
        flag_modified(plan, "document")
        db.add(plan)
    db.commit()


def start_goal(db: Session, user, org_id: int | None) -> str:
    """A new draft goal for the learner, opened in its setup chat (the same as Start a goal in the app)."""
    from src.db.users import PublicUser
    from src.services.goals import launch

    started = launch.start(db, PublicUser(**user.model_dump()), org_id)
    return f"/plans/{started['goal']['goal_uuid']}/launch"


# Readable lines ----------------------------------------------------------------------------------------------------


def _short(value) -> str:
    if isinstance(value, dict):
        value = value.get("title") or value.get("name") or " · ".join(_short(item) for item in value.values() if isinstance(item, (str, int, float)))
    elif isinstance(value, (list, tuple)):
        value = " · ".join(text for text in (_short(item) for item in value[:6]) if text)
    text = " ".join(str(value if value is not None else "").split())
    return text if len(text) <= MAX_VALUE else text[: MAX_VALUE - 1] + "…"


def _label(key: str) -> str:
    return str(key).replace("_", " ").strip().capitalize()


def fact_lines(facts: list) -> list[dict]:
    """What Coach sees on the page, as label and value lines instead of raw JSON."""
    lines: list[dict] = []
    for fact in facts or []:
        if not isinstance(fact, dict):
            text = _short(fact)
            if text:
                lines.append({"label": "", "value": text})
            continue
        for key, value in fact.items():
            text = _short(value)
            if text and len(lines) < 40:
                lines.append({"label": _label(key), "value": text})
    return lines


def knows_lines(context: dict) -> list[dict]:
    """What Coach knows about the learner, grouped as Who, Strengths, Now, Goals and Finished."""
    who, doing = context.get("who") or {}, context.get("doing") or {}
    lines = []
    who_bits = [who.get(key) for key in ("headline", "bio", "location") if who.get(key)] + [f"{label}: {value}" for label, value in (who.get("details") or {}).items()]
    rows = (
        ("Who", who_bits),
        ("Strengths", who.get("strengths") or []),
        ("Values", who.get("values") or []),
        ("Now", [f"{item.get('title', '')}{' at ' + item['where'] if item.get('where') else ''}" for item in who.get("now") or []]),
        ("Projects", [item.get("title", "") for item in who.get("projects") or []]),
        ("Finds hard", who.get("hard_about_planning") or []),
        ("Goals", [f"{goal.get('title', '')} · {goal.get('progress', '')}".strip(" ·") + (f" · next: {goal['next_steps'][0]}" if goal.get("next_steps") else "")
                   for goal in doing.get("goals") or []]),
        ("Finished", [goal.get("title", "") for goal in doing.get("finished") or []]),
    )
    for label, values in rows:
        text = _short([value for value in values if value])
        if text:
            lines.append({"label": label, "value": text})
    return lines
