"""Reading and saving a coach activity's script for the builder (CO-6). Staff who can build plans only (CH-70)."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy.orm.attributes import flag_modified
from sqlmodel import Session, select

from src.db.goals import GoalTemplate
from src.db.learning import LearningActivity
from src.db.users import PublicUser
from src.security.org_auth import require_org_admin
from src.services.coach.activity_script import SCRIPT_KEY, ScriptError, answers, script_of, validate_script


def _working(db: Session, org_id: int, activity_uuid: str) -> tuple[LearningActivity, GoalTemplate]:
    """The template's working (draft) coach activity; anything else is not found, so nothing leaks across orgs."""
    uuid = activity_uuid if activity_uuid.startswith("learning_activity_") else f"learning_activity_{activity_uuid}"
    activity = db.exec(select(LearningActivity).where(LearningActivity.activity_uuid == uuid)).first()
    template = db.get(GoalTemplate, activity.goal_template_id) if activity and activity.goal_template_id else None
    if (not activity or not template or activity.org_id != org_id or template.org_id != org_id
            or activity.frozen_from_id is not None or script_of(activity.settings) is None):
        raise HTTPException(status_code=404, detail="Coach activity not found")
    return activity, template


def _view(activity: LearningActivity, template: GoalTemplate) -> dict:
    script = script_of(activity.settings) or {}
    return {
        "activity_uuid": activity.activity_uuid,
        "title": activity.title,
        "update_date": activity.update_date,
        "template": {"template_uuid": template.template_uuid, "title": template.title, "org_id": template.org_id},
        "script": script,
        "answers": answers(script),
    }


def get_script(db: Session, current_user: PublicUser, org_id: int, activity_uuid: str) -> dict:
    require_org_admin(current_user.id, org_id, db, "build_plans")
    return _view(*_working(db, org_id, activity_uuid))


def save_script(db: Session, current_user: PublicUser, org_id: int, activity_uuid: str, script: dict, title: str | None = None) -> dict:
    """Replace the draft's script (and its name). Learners get it when the plan is published."""
    require_org_admin(current_user.id, org_id, db, "build_plans")
    activity, template = _working(db, org_id, activity_uuid)
    try:
        clean = validate_script(script)
    except ScriptError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    activity.settings = {**(activity.settings or {}), SCRIPT_KEY: clean}
    flag_modified(activity, "settings")
    if title is not None and title.strip():
        activity.title = title.strip()[:300]
    activity.update_date = datetime.now(timezone.utc).isoformat()
    db.add(activity)
    db.commit()
    db.refresh(activity)
    return _view(activity, template)
