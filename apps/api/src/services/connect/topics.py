"""An organization's inbox, as the learner and the staff who answer it see it (TH-2).

Every organization a learner belongs to, and Life2Launch, has an inbox the learner can write to (CN-60). It is the
learner's chat with that organization (school_chats.school_chat), split into topics: the learner starts one for each
subject, and staff answer in it. A topic is read by the learner and the organization's staff who answer its inbox,
never by the learner's team or by other learners (CN-61), and never a private chat with one staff member: everyone
who answers the inbox reads it (CN-62). Life2Launch's inbox is there from a learner's first visit to Connect (CN-63).
"""

from __future__ import annotations

from uuid import uuid4

from fastapi import HTTPException
from sqlmodel import Session, col, func, select

from src.db.conversations import Conversation, ConversationMember, ConversationMessage, ConversationTopic, ConversationTopicMember
from src.db.organizations import Organization
from src.db.users import PublicUser
from src.services.connect import chats, people, visibility
from src.services.goals.sharing_roles import _stamp, org_summary
from src.services.school import chats as school_chats, roles

TITLE_MAX = 80


def platform_org(db: Session) -> Organization | None:
    """Life2Launch: the platform's owner organization (the lowest id)."""
    return db.exec(select(Organization).order_by(col(Organization.id))).first()


def ensure_platform_inbox(db: Session, user_id: int) -> Conversation | None:
    """The learner's inbox with Life2Launch, there the first time they open Connect (CN-63). Staff get none."""
    org = platform_org(db)
    if not org or roles.org_role(db, int(org.id), user_id) in roles.STAFF_ROLES:  # type: ignore[arg-type]
        return None
    found = school_chats.find(db, int(org.id), user_id)  # type: ignore[arg-type]
    return found or school_chats.school_chat(db, int(org.id), user_id)  # type: ignore[arg-type]


def _inbox(db: Session, current_user: PublicUser, conversation_uuid: str) -> tuple[Conversation, ConversationMember]:
    conversation, member = chats._membership(db, conversation_uuid, int(current_user.id))  # type: ignore[arg-type]
    if conversation.kind != school_chats.SCHOOL:
        raise HTTPException(status_code=404, detail="Inbox not found")
    return conversation, member


def _learner_of(conversation: Conversation) -> int:
    return int((conversation.direct_key or "school:0:0").split(":")[2])


def _staff_name(db: Session, conversation: Conversation) -> str:
    org = db.get(Organization, conversation.org_id) if conversation.org_id else None
    return org.name if org else "the organization"


def _messages(db: Session, conversation: Conversation, viewer: int, topic: ConversationTopic | None):
    query = visibility.for_viewer(select(ConversationMessage).where(ConversationMessage.conversation_id == conversation.id), db, conversation, viewer)
    return query.where(ConversationMessage.topic_id == topic.id) if topic else query.where(col(ConversationMessage.topic_id).is_(None))


def _topic_row(db: Session, conversation: Conversation, member: ConversationMember, topic: ConversationTopic) -> dict:
    viewer = member.user_id
    learner = _learner_of(conversation)
    rows = db.exec(_messages(db, conversation, viewer, topic).order_by(col(ConversationMessage.creation_date), col(ConversationMessage.id))).all()
    answered = []
    for message in rows:
        if message.sender_user_id and message.sender_user_id != learner and message.sender_user_id not in answered:
            answered.append(message.sender_user_id)
    latest = rows[-1] if rows else None
    unread = sum(1 for message in rows if message.sender_user_id != viewer and (not member.last_read_at or message.update_date > member.last_read_at))
    sender = people.person(db, latest.sender_user_id) if latest and latest.sender_user_id else None
    return {
        "topic_uuid": topic.topic_uuid, "title": topic.title, "count": len(rows), "unread": unread,
        "answered_by": [person["name"] for person in (people.person(db, user_id) for user_id in answered) if person],
        "latest": {"who": sender["name"] if sender else None, "mine": bool(latest and latest.sender_user_id == viewer), "text": chats._message_dict(db, latest, viewer)["preview"] or latest.body} if latest else None,
        "time": latest.creation_date if latest else topic.creation_date,
    }


def inbox(db: Session, current_user: PublicUser, conversation_uuid: str) -> dict:
    """The inbox: its organization, who reads it, and its topics newest first."""
    conversation, member = _inbox(db, current_user, conversation_uuid)
    topics = db.exec(select(ConversationTopic).where(ConversationTopic.conversation_id == conversation.id)).all()
    viewer = int(current_user.id)  # type: ignore[arg-type]
    # A topic only for some people (C-1) is listed only for them.
    topics = [topic for topic in topics if _reads(db, conversation, topic, viewer)]
    rows = sorted((_topic_row(db, conversation, member, topic) for topic in topics), key=lambda row: row["time"], reverse=True)
    loose = db.exec(select(func.count()).select_from(_messages(db, conversation, viewer, None).subquery())).one()
    name = _staff_name(db, conversation)
    learner = _learner_of(conversation)
    return {
        "conversation_uuid": conversation.conversation_uuid, "org": org_summary(db, conversation.org_id),
        "learner": people.person(db, learner), "is_learner": viewer == learner, "topics": rows, "earlier": int(loose),
        "readers": f"Any {name} staff member can read and answer. Messages are kept, and staff can’t start private chats.",
    }


def topic(db: Session, current_user: PublicUser, conversation_uuid: str, topic_uuid: str | None) -> dict:
    """One topic's messages, oldest first (or, with no topic, the messages from before topics)."""
    conversation, member = _inbox(db, current_user, conversation_uuid)
    found = _find(db, conversation, topic_uuid, int(current_user.id)) if topic_uuid else None  # type: ignore[arg-type]
    viewer = int(current_user.id)  # type: ignore[arg-type]
    rows = db.exec(_messages(db, conversation, viewer, found).order_by(col(ConversationMessage.creation_date), col(ConversationMessage.id))).all()
    from src.services.connect import reactions

    cache: dict = {chats.REACTIONS: reactions.prefetch(db, [int(message.id) for message in rows])}  # type: ignore[arg-type]
    return {
        "conversation_uuid": conversation.conversation_uuid, "topic_uuid": found.topic_uuid if found else None,
        "title": found.title if found else "Earlier messages",
        "readers": f"{_staff_name(db, conversation)} staff can read this topic. Your team can’t.",
        "messages": [chats._message_dict(db, message, viewer, cache) for message in rows],
        "can_post": member.status == "active",
    }


def _reads(db: Session, conversation: Conversation, topic: ConversationTopic, viewer: int) -> bool:
    """Every topic is for the learner and whoever answers the inbox, but one only for some people (C-1) is for them alone."""
    return topic.everyone or viewer == _learner_of(conversation) or bool(db.exec(select(ConversationTopicMember.id).where(ConversationTopicMember.topic_id == topic.id, ConversationTopicMember.user_id == viewer)).first())


def _find(db: Session, conversation: Conversation, topic_uuid: str, viewer: int) -> ConversationTopic:
    found = db.exec(select(ConversationTopic).where(ConversationTopic.topic_uuid == topic_uuid, ConversationTopic.conversation_id == conversation.id)).first()
    if not found or not _reads(db, conversation, found, viewer):
        raise HTTPException(status_code=404, detail="Topic not found")
    return found


def _title(body: str, title: str | None) -> str:
    text = (title or body).strip().splitlines()[0] if (title or body).strip() else ""
    if not text:
        raise HTTPException(status_code=422, detail="Write your question first")
    return text if len(text) <= TITLE_MAX else text[: TITLE_MAX - 1].rstrip() + "…"


def _file(db: Session, sent: dict, found: ConversationTopic) -> None:
    message = db.exec(select(ConversationMessage).where(ConversationMessage.message_uuid == sent["message_uuid"])).one()
    message.topic_id = found.id
    found.update_date = message.creation_date
    db.add(message)
    db.add(found)
    db.commit()


def start(db: Session, current_user: PublicUser, conversation_uuid: str, body: str, title: str | None = None) -> dict:
    """The learner starts a topic with their first message (CN-60). Only the learner starts topics."""
    conversation, _ = _inbox(db, current_user, conversation_uuid)
    if int(current_user.id) != _learner_of(conversation):  # type: ignore[arg-type]
        raise HTTPException(status_code=403, detail="The learner starts topics. Answer in one of theirs.")
    now = _stamp()
    found = ConversationTopic(topic_uuid=f"topic_{uuid4()}", conversation_id=int(conversation.id), title=_title(body, title),  # type: ignore[arg-type]
                              created_by_user_id=current_user.id, creation_date=now, update_date=now)
    db.add(found)
    db.flush()
    sent = chats.send(db, current_user, conversation_uuid, body, topic_id=found.id)
    _file(db, sent, found)
    return topic(db, current_user, conversation_uuid, found.topic_uuid)


def reply(db: Session, current_user: PublicUser, conversation_uuid: str, topic_uuid: str, body: str) -> dict:
    """A message in a topic, from the learner or anyone who answers the inbox."""
    conversation, _ = _inbox(db, current_user, conversation_uuid)
    found = _find(db, conversation, topic_uuid, int(current_user.id))  # type: ignore[arg-type]
    sent = chats.send(db, current_user, conversation_uuid, body, topic_id=found.id)
    _file(db, sent, found)
    return {**sent, "topic_uuid": found.topic_uuid}
