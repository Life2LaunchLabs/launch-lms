"""Invitations and notices as messages from whoever sent them.

An organization's invitation (to join it, to start a plan it assigned you, to help on a plan) or
notice (a welcome) is a card in your chat with that organization, and a person's invitation is a
card in your chat with them. Cards are answered right there and show how they were answered.
"""

from __future__ import annotations

from datetime import datetime, timezone

from sqlmodel import Session, col, select

from src.db.conversations import Conversation, ConversationMessage
from src.db.goals import Goal, GoalOwnership, GoalStatus
from src.db.messages import InboxMessage
from src.db.organizations import Organization
from src.db.users import PublicUser
from src.security.org_auth import is_org_member
from src.services.connect import chats, people
from src.services.connect.workspace import ORG_SOURCES, _value
from src.services.school import chats as school_chats

INVITATION = "invitation"
NOTICE = "notice"


def _stamp(value: datetime | str | None) -> str:
    """An ISO time with its zone. Stored times without one are UTC: said so, a browser would read them as its own local time."""
    if isinstance(value, str) and value:
        try:
            value = datetime.fromisoformat(value.replace(" ", "T"))
        except ValueError:
            return value
    value = value if isinstance(value, datetime) else datetime.now(timezone.utc)
    return (value if value.tzinfo else value.replace(tzinfo=timezone.utc)).isoformat()


def _where(db: Session, user_id: int, org_id: int | None, sender_id: int | None, helper: bool = False) -> Conversation | None:
    """An organization's chat with you, or your chat with the person who sent it.

    Someone invited to help on a learner's plan isn't one of the organization's people, so their
    invitation waits in their chat with whoever sent it, never in a chat with the organization.
    """
    if org_id and not helper:
        return school_chats.school_chat(db, org_id, user_id)
    if sender_id and sender_id != user_id:
        return chats.ensure_direct(db, sender_id, user_id)
    return None


def _inbox_card(message: InboxMessage) -> tuple[str, dict]:
    if message.action_kind:
        data = message.action_data or {}
        card = {"type": INVITATION, "source": "inbox", "inbox_uuid": message.message_uuid, "action_kind": message.action_kind,
                "subject": message.subject, "text": message.body, "goal_uuid": data.get("goal_uuid") if isinstance(data.get("goal_uuid"), str) else None}
        return message.body or message.subject, card
    return message.subject, {"type": NOTICE, "subject": message.subject, "text": message.body}


def _goal_card(db: Session, goal: Goal) -> tuple[str, dict]:
    org = db.get(Organization, goal.org_id) if goal.org_id else None
    body = f"{org.name if org else 'An organization'} invited you to start {goal.title}"
    return body, {"type": INVITATION, "source": "goal", "goal_uuid": goal.goal_uuid, "subject": goal.title, "text": body}


def _answered_elsewhere(message: InboxMessage, org_id: int | None, helper: bool) -> bool:
    """A person's invitation already answered (on the plan, or from its email) needs no card: placing it would only open a
    one-to-one chat with them, when the plan's own thread is where they talk now (CN-32, CN-52)."""
    return bool(message.action_kind) and (message.action_status or "pending") != "pending" and (helper or not org_id)


def deliver(db: Session, current_user: PublicUser, include: str | None = None) -> None:
    """Put invitations and notices sent to you into the chats they belong in, once each.

    ``include`` names one inbox message to place even when it was already answered (its email link opens on it).
    """
    from src.services.messages import _claim_email_messages

    _claim_email_messages(current_user, db)
    user_id = int(current_user.id)
    wanted: dict[str, tuple[int | None, int | None, str, str, dict, bool]] = {}
    for message in db.exec(select(InboxMessage).where(InboxMessage.recipient_user_id == user_id)).all():
        body, card = _inbox_card(message)
        helper = message.action_kind == "goal_invitation" and bool(message.sender_org_id) and not is_org_member(user_id, int(message.sender_org_id), db)  # type: ignore[arg-type]
        if message.message_uuid != include and _answered_elsewhere(message, message.sender_org_id, helper):
            continue
        wanted[f"chat_message_inbox_{message.message_uuid}"] = (message.sender_org_id, message.sender_user_id, _stamp(message.created_at), body, card, helper)
    # A plan an organization assigned you waits for your yes in your chat with it.
    for goal in db.exec(select(Goal).where(
        Goal.subject_user_id == user_id, Goal.ownership == GoalOwnership.EXTERNAL.value, col(Goal.source).in_(ORG_SOURCES), Goal.status == GoalStatus.PENDING.value,
    )).all():
        body, card = _goal_card(db, goal)
        wanted[f"chat_message_invite_{goal.goal_uuid}_{user_id}"] = (goal.org_id, None, _stamp(goal.creation_date), body, card, False)
    if not wanted:
        return
    have = set(db.exec(select(ConversationMessage.message_uuid).where(col(ConversationMessage.message_uuid).in_(list(wanted)))).all())
    placed = False
    for uuid, (org_id, sender_id, stamp, body, card, helper) in wanted.items():
        conversation = None if uuid in have else _where(db, user_id, org_id, sender_id, helper)
        if not conversation:
            continue
        db.add(ConversationMessage(message_uuid=uuid, conversation_id=int(conversation.id), sender_user_id=sender_id, kind="card",  # type: ignore[arg-type]
                                   body=body, card={**card, "recipient_user_id": user_id}, creation_date=stamp, update_date=stamp))
        if not conversation.last_message_at or conversation.last_message_at < stamp:
            conversation.last_message_at = conversation.update_date = stamp
            db.add(conversation)
        placed = True
    if placed:
        db.commit()


def live(db: Session, card: dict | None, viewer_id: int) -> dict | None:
    """An invitation card as it stands now: waiting, accepted or declined, and whether it's yours to answer."""
    if not card or card.get("type") != INVITATION:
        return card
    recipient = card.get("recipient_user_id")
    state = "pending"
    if card.get("source") == "goal":
        goal = db.exec(select(Goal).where(Goal.goal_uuid == card.get("goal_uuid"))).first()
        status = _value(goal.status) if goal else GoalStatus.ARCHIVED.value
        state = "pending" if status == GoalStatus.PENDING.value else "declined" if status == GoalStatus.ARCHIVED.value else "accepted"
    else:
        message = db.exec(select(InboxMessage).where(InboxMessage.message_uuid == card.get("inbox_uuid"))).first()
        state = (message.action_status or "pending") if message else "expired"
    mine = recipient == viewer_id
    summary = None if mine else people.person(db, recipient)
    return {**card, "state": state, "for_me": mine, "for_name": summary["name"] if summary else None}


def find_invitation(db: Session, current_user: PublicUser, invitation_uuid: str) -> dict:
    """The chat holding your invitation to a plan, so the link in its email opens right on it.

    Only the invited address sees it: anyone else (or a signed-in account with another address) gets a 404
    that says which address it was sent to is not this one, never whose it is.
    """
    from fastapi import HTTPException

    mine = [message for message in db.exec(select(InboxMessage).where(
        InboxMessage.recipient_user_id == int(current_user.id), InboxMessage.action_kind == "goal_invitation",  # type: ignore[arg-type]
    )).all() if (message.action_data or {}).get("invitation_uuid") == invitation_uuid]
    if not mine:
        raise HTTPException(status_code=404, detail={"code": "invitation_not_for_you", "message": "This invitation was sent to a different email address, or it no longer exists."})
    message = max(mine, key=lambda item: (item.created_at or datetime.min, item.id or 0))  # a resend is a newer copy
    deliver(db, current_user, include=message.message_uuid)
    placed = db.exec(select(ConversationMessage).where(ConversationMessage.message_uuid == f"chat_message_inbox_{message.message_uuid}")).first()
    conversation = db.get(Conversation, placed.conversation_id) if placed else None
    if not conversation:
        raise HTTPException(status_code=404, detail={"code": "invitation_not_placed", "message": "This invitation isn't in your chats yet."})
    return {"conversation_uuid": conversation.conversation_uuid, "message_uuid": placed.message_uuid, "state": message.action_status or "pending"}  # type: ignore[union-attr]
