"""Complete… steps on another plan (PL-12: PB-34 to PB-38).

A builder picks the plan from the plans learners can find and start in Discover (PB-34). The learner sees what it
takes (who offers it, its stages, about how long) and a Get started button (PB-35); starting it, once they confirm,
adds it to the phase this plan sits in as a goal of its own (PB-36). While they work on it the step shows that
goal's progress (PB-37), and it finishes on its own when the plan is finished and its badge earned
(``completion.on_badge_awarded`` / ``on_plan_finished``, PB-38).
"""

from __future__ import annotations

from fastapi import HTTPException
from sqlmodel import Session, col, select

from src.db.goals import DONE_STEP_STATUSES, Goal, GoalStage, GoalStep, GoalTemplate, GoalTemplateVersion, StepProgress
from src.db.organizations import Organization
from src.db.plan_joining import PlanJoin
from src.db.users import PublicUser
from src.security.org_auth import require_org_admin
from src.services.goals.document import iter_steps
from src.services.goals.plan_joining import OPEN_GOALS


def _value(item) -> str:
    return str(getattr(item, "value", item) or "")


def _plan_uuid(step: dict) -> str | None:
    config = step.get("config") or {}
    return config.get("template_uuid") if step.get("type") == "complete" and config.get("kind") == "plan" else None


def findable(db: Session, org_id: int):
    """The offers learners of this organization can find and start in Discover: its own, and the main site's (PB-34)."""
    from src.services.goals.plan_joining import offers

    found = {int(offer.template.id): offer for offer in offers(db)}  # type: ignore[arg-type]
    found.update({int(offer.template.id): offer for offer in offers(db, org_id)})  # type: ignore[arg-type]
    return found


def _weeks(document: dict) -> int:
    return sum(int(stage.get("duration_weeks") or 0) for stage in document.get("stages") or [])


def _outline(document: dict) -> list[dict]:
    return [{"title": stage.get("title") or "", "steps": len(stage.get("steps") or [])} for stage in document.get("stages") or []]


def plan_choices(db: Session, current_user: PublicUser, org_id: int, template_uuid: str | None = None) -> list[dict]:
    """The plans a Complete… step can send learners to finish: only those they can find and start (PB-34)."""
    from src.services.badges.definition import earns_badge

    require_org_admin(current_user.id, org_id, db, "build_plans")
    names = {int(org.id): org.name for org in db.exec(select(Organization)).all()}  # type: ignore[arg-type]
    rows = []
    for offer in findable(db, org_id).values():
        if offer.template.template_uuid == template_uuid:
            continue
        document = offer.version.document or {}
        rows.append({"template_uuid": offer.template.template_uuid, "title": offer.template.title, "icon": offer.template.icon,
                     "color": offer.template.color, "thumbnail_image": offer.template.thumbnail_image or "",
                     "offered_by": names.get(offer.org_id, ""), "access": offer.access, "stages": len(document.get("stages") or []),
                     "weeks": _weeks(document), "badge": earns_badge(offer.version)})
    return sorted(rows, key=lambda row: row["title"].lower())


def refuse_hidden_plans(db: Session, org_id: int, before: dict | None, after: dict) -> None:
    """A Complete… step newly pointed at a plan learners can't find or start is refused (PB-34). One that already
    pointed at it keeps saving: the builder sees it marked to check instead."""
    kept = {(step.get("key"), _plan_uuid(step)) for _, step in iter_steps(before or {})}
    wanted = {uuid for _, step in iter_steps(after) if (uuid := _plan_uuid(step)) and (step.get("key"), uuid) not in kept}
    if not wanted:
        return
    offered = {offer.template.template_uuid for offer in findable(db, org_id).values()}
    hidden = sorted(wanted - offered)
    if hidden:
        raise HTTPException(status_code=422, detail="A Complete… step can only send learners to a plan they can find and start in Discover")


def _own_goal(db: Session, template_id: int, user_id: int) -> Goal | None:
    return db.exec(select(Goal).where(Goal.template_id == template_id, Goal.subject_user_id == user_id,
                                      col(Goal.status).in_(OPEN_GOALS)).order_by(col(Goal.id).desc())).first()


def _progress(db: Session, goal: Goal) -> dict:
    """The learner's own goal for the other plan, as the step shows it (PB-37): steps done, and the stage they're in."""
    stages = db.exec(select(GoalStage).where(GoalStage.goal_id == goal.id).order_by(col(GoalStage.position))).all()
    rows = db.exec(select(GoalStep.stage_id, StepProgress.status).outerjoin(StepProgress, StepProgress.step_id == GoalStep.id)
                   .where(GoalStep.goal_id == goal.id)).all()
    done = sum(1 for _, status in rows if _value(status) in DONE_STEP_STATUSES)
    open_stages = [stage for stage in stages if any(stage_id == stage.id and _value(status) not in DONE_STEP_STATUSES for stage_id, status in rows)]
    current = open_stages[0] if open_stages else (stages[-1] if stages else None)
    return {"goal_uuid": goal.goal_uuid, "done": done, "total": len(rows), "stage_count": len(stages),
            "stage_index": stages.index(current) + 1 if current else 0, "stage_title": current.title if current else ""}


def attach(db: Session, goal: Goal, steps: list[GoalStep], views: dict[int, dict]) -> None:
    """Add what the other plan takes and the learner's own goal for it to each Complete… plan step's ``reference``."""
    plan_steps = [step for step in steps if step.type == "complete" and (step.config or {}).get("kind") == "plan" and step.badge_template_id]
    if not plan_steps:
        return
    from src.services.goals.phase_steps import phase_of

    offered = findable(db, int(goal.org_id)) if goal.org_id else {}
    phase = phase_of(db, goal)
    for step in plan_steps:
        view = views[int(step.id)]  # type: ignore[arg-type]
        reference = dict(view.get("reference") or {})
        template_id = int(step.badge_template_id)  # type: ignore[arg-type]
        offer = offered.get(template_id)
        template = offer.template if offer else db.get(GoalTemplate, template_id)
        version = offer.version if offer else (db.get(GoalTemplateVersion, template.published_version_id) if template and template.published_version_id else None)
        document = (version.document if version else None) or {}
        org = db.get(Organization, offer.org_id) if offer else None
        own = _own_goal(db, template_id, int(goal.subject_user_id)) if goal.subject_user_id else None
        reference.update({"offered_by": org.name if org else "", "can_start": bool(offer) and own is None, "stages": _outline(document),
                          "weeks": _weeks(document), "goal": _progress(db, own) if own else None,
                          "phase_title": (phase or {}).get("title") or ""})
        view["reference"] = reference


def start_plan(db: Session, current_user: PublicUser, goal_uuid: str, step_uuid: str) -> dict:
    """Get started (PB-36): the learner starts the other plan as a goal of their own, in the phase this plan sits in.
    Only the learner whose step it is can, and only a plan they could find and start in Discover."""
    from src.services.goals import access, goals, plan_joining
    from src.services.goals.phase_steps import phase_of

    goal = access.goal_or_404(db, goal_uuid)
    step = goals.step_or_404(db, goal, step_uuid)
    if goal.subject_user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the learner starts a plan from their step")
    if step.type != "complete" or (step.config or {}).get("kind") != "plan" or not step.badge_template_id:
        raise HTTPException(status_code=409, detail="This step doesn't send you to another plan")
    view = goals.goal_dict(db, goal, int(current_user.id))
    every = [item for stage in view["stages"] for item in stage["steps"]] + view["unstaged_steps"]
    shown = next((item for item in every if item["step_uuid"] == step.step_uuid), None)
    if shown and shown["locked"]:
        raise HTTPException(status_code=409, detail="This step isn't open yet")
    offer = findable(db, int(goal.org_id or 0)).get(int(step.badge_template_id))
    if offer is None:
        raise HTTPException(status_code=403, detail="This plan isn't one you can start right now")
    started = plan_joining.join(db, current_user, offer.template.template_uuid, PlanJoin(org_id=offer.org_id), commit=False)
    db.commit()
    phase = phase_of(db, goal)
    if started.get("goal_uuid") and phase:
        _place(db, int(current_user.id), started["goal_uuid"], phase["id"])
    return {**started, "goal": goals.goal_dict(db, goal, int(current_user.id))}


def _place(db: Session, user_id: int, goal_uuid: str, phase_id: str) -> None:
    """Put the new goal in the phase, unless the learner already placed it somewhere."""
    from src.db.life_plans import LifePlan

    plan = db.exec(select(LifePlan).where(LifePlan.user_id == user_id)).first()
    if plan is None:
        return
    phases = [dict(phase) for phase in (plan.document or {}).get("phases") or []]
    if any(goal_uuid in (phase.get("goals") or []) for phase in phases):
        return
    for phase in phases:
        if phase.get("id") == phase_id:
            phase["goals"] = [*(phase.get("goals") or []), goal_uuid]
    plan.document = {**(plan.document or {}), "phases": phases}
    plan.revision += 1
    db.add(plan)
    db.commit()
