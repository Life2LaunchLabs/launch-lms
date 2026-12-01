"""Coach rooms (CO-1): your Coach chats kept with what they're about. Mounted under /hub beside the Coach routes.

Every route reads or writes only the signed-in learner's own chats in one organization (CN-74)."""

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlmodel import Session

from src.core.events.database import get_db_session
from src.db.users import PublicUser
from src.security.auth import get_current_user
from src.services.hub_coach_rooms import available_tags, coach_room, coach_rooms, set_chat_tags

router = APIRouter()


class HubConversationTags(BaseModel):
    contexts: list[str] = Field(default_factory=list, max_length=8)


@router.get("/coach/rooms")
def get_coach_rooms(
    org_id: int,
    current_user: PublicUser = Depends(get_current_user),
    db_session: Session = Depends(get_db_session),
):
    """CN-21: your Coach rooms by context, newest first, then your Unfiled chats. Only ever your own chats (CN-74)."""
    return coach_rooms(db_session, org_id, current_user.id)


@router.get("/coach/contexts")
def get_coach_contexts(
    org_id: int,
    current_user: PublicUser = Depends(get_current_user),
    db_session: Session = Depends(get_db_session),
):
    """What you can tag a Coach chat with: your plans, your portfolio, your groups and the organization."""
    return available_tags(db_session, org_id, current_user.id)


@router.get("/coach/rooms/{context_key}")
def get_coach_room(
    context_key: str,
    org_id: int,
    current_user: PublicUser = Depends(get_current_user),
    db_session: Session = Depends(get_db_session),
):
    """CN-71: one of your contexts' Coach room and your chats in it."""
    return coach_room(db_session, org_id, current_user.id, context_key)


@router.put("/conversations/{conversation_uuid}/contexts")
def update_hub_conversation_contexts(
    conversation_uuid: str,
    org_id: int,
    body: HubConversationTags,
    current_user: PublicUser = Depends(get_current_user),
    db_session: Session = Depends(get_db_session),
):
    """CN-73: replace a chat's tags. Tags decide which Coach rooms list it; the chat never moves."""
    return set_chat_tags(db_session, conversation_uuid, org_id, current_user.id, body.contexts)
