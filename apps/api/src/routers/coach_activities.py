"""The coach activity builder (CO-6, CH-70 to CH-85): read and save an activity's script of beats."""

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlmodel import Session

from src.core.events.database import get_db_session
from src.db.users import PublicUser
from src.security.auth import get_current_user
from src.services.coach import activity_builder

router = APIRouter()


class ScriptSave(BaseModel):
    script: dict
    title: str | None = None


@router.get("/activities/{activity_uuid}/script")
def get_coach_activity_script(activity_uuid: str, org_id: int, current_user: PublicUser = Depends(get_current_user), db_session: Session = Depends(get_db_session)) -> dict:
    """The draft script, with its answers listed by their question."""
    return activity_builder.get_script(db_session, current_user, org_id, activity_uuid)


@router.put("/activities/{activity_uuid}/script")
def save_coach_activity_script(activity_uuid: str, org_id: int, body: ScriptSave, current_user: PublicUser = Depends(get_current_user), db_session: Session = Depends(get_db_session)) -> dict:
    """Save the draft script; learners get it when the plan is published."""
    return activity_builder.save_script(db_session, current_user, org_id, activity_uuid, body.script, body.title)
