"""Reading a plan someone shares with the learner before saying yes (PN-07).

The preview is the plan's outline only: its stages, steps and what each step takes, with who shared it.
Nothing the sharer wrote into the steps comes along, and reading it changes nothing: it becomes one
of the learner's goals only when they accept.
"""

from __future__ import annotations

from fastapi import HTTPException
from sqlmodel import Session, select

from src.db.goal_sharing import PlanInvitation, PlanInvitationKind, PlanInvitationStatus
from src.db.goals import Goal, GoalOwnership, GoalStage, GoalStatus, GoalStep
from src.db.users import PublicUser
from src.services.goals.sharing import _mine
from src.services.goals.sharing_roles import _value, org_summary, user_summary

# What finishing a step of an older type takes, as a part of the one step kind would say it.
_OLD_TYPES = {"upload": "file", "write": "text", "task": "check", "event": "date"}


def _takes(step: GoalStep) -> list[dict]:
    if step.type == "step":
        return [{"kind": part.get("kind"), "label": part.get("label") or ""} for part in (step.config or {}).get("parts") or [] if part.get("required", True)]
    kind = _OLD_TYPES.get(step.type)
    return [{"kind": kind, "label": ""}] if kind else []


def _person(db: Session, user_id: int | None) -> dict | None:
    """Who shared it: name and picture only."""
    person = user_summary(db, user_id)
    return {"name": person["name"], "avatar_image": person["avatar_image"]} if person else None


def outline(db: Session, goal: Goal) -> dict:
    """The plan in full as the learner would get it: stages in order, each with its steps."""
    stages = db.exec(select(GoalStage).where(GoalStage.goal_id == goal.id).order_by(GoalStage.position, GoalStage.id)).all()  # type: ignore[arg-type]
    steps = db.exec(select(GoalStep).where(GoalStep.goal_id == goal.id).order_by(GoalStep.position, GoalStep.id)).all()  # type: ignore[arg-type]

    def step_view(step: GoalStep) -> dict:
        return {"step_uuid": step.step_uuid, "type": step.type, "title": step.title, "description": step.description or "",
                "icon": (step.config or {}).get("icon"), "takes": _takes(step)}

    groups = [{"stage_uuid": stage.stage_uuid, "title": stage.title, "steps": [step_view(step) for step in steps if step.stage_id == stage.id]} for stage in stages]
    loose = [step_view(step) for step in steps if step.stage_id is None or step.stage_id not in {stage.id for stage in stages}]
    if loose:
        groups.insert(0, {"stage_uuid": None, "title": "", "steps": loose})
    return {"title": goal.title, "description": goal.description or "", "icon": (goal.details or {}).get("icon"),
            "stages": [group for group in groups if group["steps"]], "step_count": len(steps)}


def for_invitation(db: Session, current_user: PublicUser, invitation_uuid: str) -> dict:
    """A plan shared by invitation, for the person it was sent to while it is still waiting for their answer."""
    invitation = db.exec(select(PlanInvitation).where(
        PlanInvitation.invitation_uuid == invitation_uuid, PlanInvitation.goal_id.is_not(None), _mine(current_user),  # type: ignore[union-attr]
        PlanInvitation.status == PlanInvitationStatus.PENDING, PlanInvitation.kind == PlanInvitationKind.SUBJECT,
    )).first()
    goal = db.get(Goal, invitation.goal_id) if invitation else None
    if not invitation or not goal:
        raise HTTPException(status_code=404, detail="Shared plan not found")
    return {**outline(db, goal), "shared_by": _person(db, invitation.invited_by_user_id),
            "organization": org_summary(db, goal.org_id) if _value(goal.ownership) == GoalOwnership.EXTERNAL.value else None}


def for_pending_goal(db: Session, current_user: PublicUser, goal_uuid: str) -> dict:
    """A goal an organization handed the learner, while it waits for their answer."""
    goal = db.exec(select(Goal).where(Goal.goal_uuid == goal_uuid, Goal.subject_user_id == current_user.id, Goal.status == GoalStatus.PENDING)).first()
    if not goal:
        raise HTTPException(status_code=404, detail="Shared plan not found")
    return {**outline(db, goal), "shared_by": _person(db, goal.owner_user_id) if goal.owner_user_id != current_user.id else None,
            "organization": org_summary(db, goal.org_id)}
