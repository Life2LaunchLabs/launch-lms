"""Goals Coach drafts with the learner in chat (CO-5, CH-62 to CH-64): add, Not now, and Undo that change."""

from fastapi import APIRouter, Depends
from sqlmodel import Session

from src.core.events.database import get_db_session
from src.db.users import PublicUser
from src.security.auth import get_current_user
from src.services.coach import goal_drafts

router = APIRouter()


@router.post("/goal-drafts/{draft_uuid}/add")
def add_hub_goal_draft(draft_uuid: str, org_id: int, current_user: PublicUser = Depends(get_current_user), db_session: Session = Depends(get_db_session)) -> dict:
    """Make the draft the learner's own goal, in their current phase."""
    return goal_drafts.add_draft(db_session, current_user, org_id, draft_uuid)


@router.post("/goal-drafts/{draft_uuid}/not-now")
def drop_hub_goal_draft(draft_uuid: str, org_id: int, current_user: PublicUser = Depends(get_current_user), db_session: Session = Depends(get_db_session)) -> dict:
    """Drop the draft; nothing was made."""
    return goal_drafts.drop_draft(db_session, current_user, org_id, draft_uuid)


@router.post("/goal-drafts/{draft_uuid}/undo")
def undo_hub_goal_draft_change(draft_uuid: str, org_id: int, current_user: PublicUser = Depends(get_current_user), db_session: Session = Depends(get_db_session)) -> dict:
    """Put back the draft from before this change; returns that draft."""
    return goal_drafts.undo_change(db_session, current_user, org_id, draft_uuid)
