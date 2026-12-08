"""Blocking and reporting in a chat: moved out of chats.py to keep it under the size limit."""

from __future__ import annotations

from uuid import uuid4

from fastapi import HTTPException
from sqlmodel import Session, select

from src.db.conversations import ChatReportCreate, Conversation, ConversationMessage, ConversationReport, UserBlock
from src.db.users import PublicUser, User
from src.services.connect import people
from src.services.connect.chats import _direct, _members, _membership, _set_status, counts
from src.services.goals.sharing_roles import _stamp


def _other(db: Session, conversation: Conversation, user_id: int) -> int:
    others = [item.user_id for item in _members(db, conversation) if item.user_id != user_id]
    if conversation.kind != "direct" or not others:
        raise HTTPException(status_code=422, detail="Only direct chats can be blocked")
    return others[0]


def block(db: Session, current_user: PublicUser, conversation_uuid: str) -> dict:
    """Block the other person: neither of you can message the other, and the chat leaves your list."""
    conversation, member = _membership(db, conversation_uuid, current_user.id)
    other = _other(db, conversation, current_user.id)
    if other not in people.blocked_by_me(db, current_user.id):
        db.add(UserBlock(blocker_user_id=current_user.id, blocked_user_id=other, creation_date=_stamp()))
    _set_status(db, member, "blocked")
    db.commit()
    return counts(db, current_user)


def list_blocked(db: Session, current_user: PublicUser) -> list[dict]:
    return [summary for summary in (people.person(db, user_id) for user_id in sorted(people.blocked_by_me(db, current_user.id))) if summary]


def unblock(db: Session, current_user: PublicUser, user_uuid: str) -> dict:
    user = db.exec(select(User).where(User.user_uuid == user_uuid)).first()
    row = db.exec(select(UserBlock).where(UserBlock.blocker_user_id == current_user.id, UserBlock.blocked_user_id == user.id)).first() if user else None
    if not row:
        raise HTTPException(status_code=404, detail="You haven't blocked them")
    db.delete(row)
    conversation = _direct(db, current_user.id, int(user.id))  # type: ignore[union-attr, arg-type]
    if conversation:
        _, member = _membership(db, conversation.conversation_uuid, current_user.id)
        if member.status == "blocked":
            _set_status(db, member, "active")
    db.commit()
    return {"unblocked": True, "user_uuid": user_uuid}


def report(db: Session, current_user: PublicUser, conversation_uuid: str, payload: ChatReportCreate) -> dict:
    conversation, _ = _membership(db, conversation_uuid, current_user.id)
    message = db.exec(select(ConversationMessage).where(
        ConversationMessage.conversation_id == conversation.id, ConversationMessage.message_uuid == payload.message_uuid,
    )).first() if payload.message_uuid else None
    if payload.message_uuid and not message:
        raise HTTPException(status_code=404, detail="Message not found")
    reported = message.sender_user_id if message else (_other(db, conversation, current_user.id) if conversation.kind == "direct" else None)
    db.add(ConversationReport(
        report_uuid=f"chat_report_{uuid4()}", conversation_id=conversation.id, message_id=message.id if message else None,
        reporter_user_id=current_user.id, reported_user_id=reported, reason=payload.reason.strip(),
        excerpt=message.body[:2000] if message else None, creation_date=_stamp(),
    ))
    db.commit()
    if payload.block and conversation.kind == "direct":
        block(db, current_user, conversation_uuid)
    return {"reported": True, "blocked": bool(payload.block and conversation.kind == "direct")}
