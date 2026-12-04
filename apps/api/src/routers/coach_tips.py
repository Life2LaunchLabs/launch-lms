"""First-time tips from Coach: the learner's dismissed tips (CH-24)."""

from fastapi import APIRouter, Depends
from sqlmodel import Session

from src.core.events.database import get_db_session
from src.db.users import PublicUser
from src.security.auth import get_authenticated_user
from src.services.users import coach_tips

router = APIRouter()


@router.get("/users/me/coach-tips", tags=["users"])
def api_get_my_coach_tips(db_session: Session = Depends(get_db_session), current_user: PublicUser = Depends(get_authenticated_user)) -> dict:
    """The keys of the first-time tips you've dismissed."""
    return coach_tips.get_mine(db_session, current_user)


@router.post("/users/me/coach-tips/{tip_key}/dismiss", tags=["users"])
def api_dismiss_coach_tip(tip_key: str, db_session: Session = Depends(get_db_session), current_user: PublicUser = Depends(get_authenticated_user)) -> dict:
    """Dismiss a first-time tip for good."""
    return coach_tips.dismiss(db_session, current_user, tip_key)
