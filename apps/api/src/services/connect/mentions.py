"""Mentions (TH-11, CN-120 to CN-123): mentioning someone who can read the room you're writing in.

Who can be mentioned is who can read the room, by the thread's own rules (services/connect/visibility.py): a plan
thread's Main thread, My team or Staff notes, a group thread's posts or replies to staff, an inbox's or a team
thread's topic. Anyone else is never offered, never named and never told (CN-121). A learner mentions staff and their
own team, never another learner (CN-122). The person mentioned is told, with a link to the message in its room (CN-123).
"""

from __future__ import annotations

import re

from sqlmodel import Session, select

from src.db.conversations import Conversation, ConversationMember, ConversationMessage, ConversationTopic
from src.db.users import PublicUser, User
from src.services.connect import people, visibility
from src.services.goals.sharing_roles import _stamp

MENTIONED = "mentioned"
USER_TOKEN = re.compile(r"<user:([A-Za-z0-9_.-]+)>")


def _org_id(db: Session, conversation: Conversation) -> int | None:
    from src.services.connect import rooms

    if conversation.org_id:
        return int(conversation.org_id)
    goal = rooms.goal_of(db, conversation) if conversation.kind == rooms.GOAL else None
    return int(goal.org_id) if goal and goal.org_id else None


def learner_limit(db: Session, conversation: Conversation, sender_id: int) -> set[int] | None:
    """CN-122: the people a learner may mention (their organization's staff and their own team), or None for anyone else."""
    from src.services.connect import rooms, team
    from src.services.school import roles

    org_id = _org_id(db, conversation)
    if not org_id or roles.org_role(db, org_id, sender_id) != "learner":
        return None
    allowed = set(roles.staff_ids(db, org_id)) | set(team.member_ids(db, sender_id)) | set(team.teams_of(db, sender_id))
    goal = rooms.goal_of(db, conversation) if conversation.kind == rooms.GOAL else None
    if goal and rooms.learner_of(goal) == sender_id:
        # Their own plan: the people they gave it to are their team too.
        allowed |= {user_id for user_id, held in rooms.readers(db, goal).items() if rooms.TEAM in held}
    return allowed


def _candidates(db: Session, conversation: Conversation) -> set[int]:
    """Who might read a room of this thread: its active members, and in a plan thread everyone on the plan."""
    from src.services.connect import rooms

    found = {int(user_id) for user_id in db.exec(select(ConversationMember.user_id).where(
        ConversationMember.conversation_id == conversation.id, ConversationMember.status == "active")).all()}
    goal = rooms.goal_of(db, conversation) if conversation.kind == rooms.GOAL else None
    if goal:
        found |= set(rooms.readers(db, goal))
    return found


def readers(db: Session, conversation: Conversation, room: str, topic_id: int | None = None, among: set[int] | None = None,
            sender_id: int | None = None) -> set[int]:
    """Who would read a message this person writes now in this room (and topic) of the thread, by the thread's own rules.

    A trial message is written by them and taken back, so the answer is the one the thread gives their real messages: a
    learner's reply to staff in a group thread is read by staff and its writer (CN-92), so the writer must be the sender.
    """
    from src.services.connect import notify, rooms

    wanted = _candidates(db, conversation) if among is None else among
    if not wanted:
        return set()
    members = {int(user_id) for user_id in db.exec(select(ConversationMember.user_id).where(
        ConversationMember.conversation_id == conversation.id, ConversationMember.status == "active")).all()}
    in_plan = conversation.kind == rooms.GOAL
    now = _stamp()
    trial = db.begin_nested()
    try:
        probe = ConversationMessage(message_uuid="chat_message_mention_probe", conversation_id=int(conversation.id), sender_user_id=sender_id,  # type: ignore[arg-type]
                                    kind="text", body="", visibility=room, topic_id=topic_id, creation_date=now, update_date=now)
        db.add(probe)
        db.flush()
        # Outside a plan thread, only the thread's own members read it; a plan thread's rooms say who reads them.
        return {user_id for user_id in wanted if (in_plan or user_id in members) and notify.readable(db, conversation, probe, user_id)}
    finally:
        trial.rollback()


def mentionable(db: Session, conversation: Conversation, sender_id: int, room: str, topic_id: int | None = None, among: set[int] | None = None) -> set[int]:
    """Who this person may mention in this room: its readers but themselves, and for a learner only staff and their team."""
    found = readers(db, conversation, room, topic_id, among, sender_id) - {sender_id}
    limit = learner_limit(db, conversation, sender_id)
    return found if limit is None else found & limit


def keep_readers(db: Session, conversation: Conversation, sender_id: int, text: str, refs: list[dict], room: str, topic_id: int | None = None) -> tuple[str, list[dict]]:
    """A message's text and tags with every mention of someone who can't be mentioned here taken out, name and all (CN-121)."""
    uuids = {ref["user_uuid"] for ref in refs if ref.get("kind") == "user"}
    if not uuids:
        return text, refs
    ids = {row.user_uuid: int(row.id) for row in db.exec(select(User).where(User.user_uuid.in_(uuids))).all()}  # type: ignore[attr-defined]
    allowed = mentionable(db, conversation, sender_id, room, topic_id, set(ids.values()))
    kept = {uuid for uuid, user_id in ids.items() if user_id in allowed}
    if kept == uuids:
        return text, refs
    text = USER_TOKEN.sub(lambda match: match.group(0) if match.group(1) in kept else "", text)
    text = re.sub(r"[ \t]{2,}", " ", text).strip()
    return text, [ref for ref in refs if ref.get("kind") != "user" or ref.get("user_uuid") in kept]


def offered(db: Session, current_user: PublicUser, conversation_uuid: str, room: str | None = None, topic_uuid: str | None = None) -> list[dict]:
    """CN-120: the people offered when this person types @ in a room of a thread, by name."""
    from src.services.connect import chats, rooms

    conversation, _ = chats._membership(db, conversation_uuid, int(current_user.id))  # type: ignore[arg-type]
    staff_only, stored = chats.writing_room(db, conversation, int(current_user.id), room == visibility.STAFF, room)  # type: ignore[arg-type]
    topic = db.exec(select(ConversationTopic).where(ConversationTopic.conversation_id == conversation.id, ConversationTopic.topic_uuid == topic_uuid)).first() if topic_uuid else None
    if topic_uuid and not topic:
        return []
    where = visibility.STAFF if staff_only else stored or visibility.ALL
    topic_id = int(topic.id) if topic else None  # type: ignore[arg-type]
    if not readers(db, conversation, where, topic_id, {int(current_user.id)}, int(current_user.id)):  # type: ignore[arg-type]
        return []
    among = None
    if conversation.kind == rooms.GOAL:
        # Admins read every plan of theirs, but only the people on the plan are offered (rooms.room_people).
        goal = rooms.goal_of(db, conversation)
        among = set(rooms.readers(db, goal)) if goal else set()
    found = [people.person(db, user_id) for user_id in mentionable(db, conversation, int(current_user.id), where, topic_id, among)]  # type: ignore[arg-type]
    return sorted((item for item in found if item), key=lambda item: (item.get("name") or "").lower())


def tell(db: Session, conversation: Conversation, message: ConversationMessage, sender_id: int) -> list[dict]:
    """CN-123: each person mentioned (all of them readers, keep_readers saw to that) is told, with a link to the message."""
    from src.services.notifications.outbox import notify

    outcomes = []
    uuids = [ref["user_uuid"] for ref in message.refs or [] if ref.get("kind") == "user"]
    for user in db.exec(select(User).where(User.user_uuid.in_(uuids or [""]))).all():  # type: ignore[attr-defined]
        if int(user.id) == sender_id:  # type: ignore[arg-type]
            continue
        notify(db, MENTIONED, int(user.id), org_id=conversation.org_id, actor_user_id=sender_id,  # type: ignore[arg-type]
               dedupe_key=f"{MENTIONED}:{message.message_uuid}:{user.id}",
               data={"conversation_uuid": conversation.conversation_uuid, "message_uuid": message.message_uuid})
        outcomes.append({"user": people.person(db, int(user.id)), "status": "notified"})  # type: ignore[arg-type]
    return outcomes


def link(conversation: Conversation, message: ConversationMessage) -> str:
    """Where a mention takes its reader: the message, in its room."""
    room = "" if message.visibility in (visibility.ALL, "reply") or conversation.kind != "goal" else f"&room={message.visibility}"
    return f"/connect/{conversation.conversation_uuid}?message={message.message_uuid}{room}"
