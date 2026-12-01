"""The team thread (TH-3, CN-52): one conversation per learner with the people on their team, in topics.

The learner starts a topic and picks who's in it; talk with one member is a topic with that one member, never a
separate direct thread. A topic is read by the learner and the members in it (everyone on the team when it's for
everyone); what's written outside a topic is for everyone. Staff never read it (CN-33): only the learner and their
team are members. Someone taken off the team leaves the thread and every topic at once, and their earlier messages
stay, marked as from someone no longer on the team (CN-55).
"""

from __future__ import annotations

from uuid import uuid4

from fastapi import HTTPException
from sqlmodel import Session, col, select

from src.db.conversations import Conversation, ConversationMember, ConversationMessage, ConversationTopic, ConversationTopicMember
from src.db.users import PublicUser, User
from src.services.connect import chats, people
from src.services.goals.sharing_roles import _stamp

TEAM = "team"
TITLE_MAX = 80


def member_ids(db: Session, learner_id: int) -> list[int]:
    from src.services.connect import team

    return team.member_ids(db, learner_id)


def label(db: Session, learner_id: int, user_id: int) -> str:
    from src.services.connect import team

    return team.label(db, learner_id, user_id)


def on_team(db: Session, learner_id: int, user_id: int) -> bool:
    return user_id in member_ids(db, learner_id)


def _key(learner_id: int) -> str:
    return f"{TEAM}:{learner_id}"


def learner_of(conversation: Conversation) -> int:
    return int((conversation.direct_key or "team:0").split(":")[1])


def _sync(db: Session, conversation: Conversation, learner_id: int) -> None:
    """The thread's members are the learner and everyone on their team now; anyone taken off loses it at once."""
    wanted = {learner_id, *member_ids(db, learner_id)}
    now = _stamp()
    have = {member.user_id: member for member in db.exec(select(ConversationMember).where(ConversationMember.conversation_id == conversation.id)).all()}
    for user_id, member in have.items():
        if user_id not in wanted:
            db.delete(member)
    for user_id in wanted - set(have):
        db.add(ConversationMember(conversation_id=int(conversation.id), user_id=user_id, status="active", creation_date=now, update_date=now))  # type: ignore[arg-type]
    db.flush()


def drop_member(db: Session, learner_id: int, user_id: int) -> None:
    """Take someone out of the team thread and every topic in it (CN-55). Their messages stay."""
    conversation = thread_for(db, learner_id, create=False)
    if not conversation:
        return
    topic_ids = db.exec(select(ConversationTopic.id).where(ConversationTopic.conversation_id == conversation.id)).all()
    for item in db.exec(select(ConversationTopicMember).where(col(ConversationTopicMember.topic_id).in_(topic_ids or [0]), ConversationTopicMember.user_id == user_id)).all():
        db.delete(item)
    db.flush()
    _sync(db, conversation, learner_id)


def thread_for(db: Session, learner_id: int, create: bool = True) -> Conversation | None:
    """The learner's team thread, its members brought up to date. Made the first time someone joins the team."""
    conversation = db.exec(select(Conversation).where(Conversation.kind == TEAM, Conversation.direct_key == _key(learner_id))).first()
    if not conversation:
        if not create:
            return None
        now = _stamp()
        conversation = Conversation(conversation_uuid=f"chat_{uuid4()}", kind=TEAM, direct_key=_key(learner_id), created_by_user_id=learner_id, creation_date=now, update_date=now)
        db.add(conversation)
        db.flush()
    _sync(db, conversation, learner_id)
    return conversation


def narrow(query, db: Session, conversation: Conversation, user_id: int | None):
    """What one person reads in a team thread: everything for the learner; for a member, what's for everyone and their own topics."""
    if user_id and user_id == learner_of(conversation):
        return query
    mine = select(ConversationTopicMember.topic_id).where(ConversationTopicMember.user_id == (user_id or 0))
    hidden = select(ConversationTopic.id).where(ConversationTopic.conversation_id == conversation.id, ConversationTopic.everyone == False, col(ConversationTopic.id).not_in(mine))  # noqa: E712
    return query.where(col(ConversationMessage.topic_id).is_(None) | col(ConversationMessage.topic_id).not_in(hidden))


def _open(db: Session, current_user: PublicUser, conversation_uuid: str) -> tuple[Conversation, ConversationMember, int]:
    conversation, member = chats._membership(db, conversation_uuid, int(current_user.id))  # type: ignore[arg-type]
    if conversation.kind != TEAM:
        raise HTTPException(status_code=404, detail="Team thread not found")
    return conversation, member, learner_of(conversation)


def _topic_people(db: Session, topic: ConversationTopic, learner_id: int) -> list[int]:
    if topic.everyone:
        return member_ids(db, learner_id)
    return [int(user_id) for user_id in db.exec(select(ConversationTopicMember.user_id).where(ConversationTopicMember.topic_id == topic.id).order_by(col(ConversationTopicMember.id))).all()]


def _readable(db: Session, topic: ConversationTopic, learner_id: int, viewer: int) -> bool:
    return viewer == learner_id or viewer in _topic_people(db, topic, learner_id)


def _find(db: Session, conversation: Conversation, topic_uuid: str, learner_id: int, viewer: int) -> ConversationTopic:
    found = db.exec(select(ConversationTopic).where(ConversationTopic.topic_uuid == topic_uuid, ConversationTopic.conversation_id == conversation.id)).first()
    if not found or not _readable(db, found, learner_id, viewer):
        raise HTTPException(status_code=404, detail="Topic not found")
    return found


def _shown_title(db: Session, topic: ConversationTopic, learner_id: int, viewer: int) -> str:
    """A topic's name. Talk with one member has none of its own: each side sees the other's name."""
    if topic.title:
        return topic.title
    picked = _topic_people(db, topic, learner_id)
    other = learner_id if viewer != learner_id else (picked[0] if picked else None)
    return (people.person(db, other) or {}).get("name", "Topic") if other else "Topic"


def _names(db: Session, ids: list[int], viewer: int) -> list[str]:
    # The viewer comes first, as "you": "you and Pat Parent".
    ordered = ([viewer] if viewer in ids else []) + [user_id for user_id in ids if user_id != viewer]
    return ["you" if user_id == viewer else (people.person(db, user_id) or {}).get("name", "Someone") for user_id in ordered]


def _who(db: Session, topic: ConversationTopic, learner_id: int, viewer: int) -> str:
    if topic.everyone:
        return "everyone"
    picked = _topic_people(db, topic, learner_id)
    return " and ".join(_names(db, [learner_id, *picked], viewer)) if len(picked) <= 2 else f"you and {len(picked)} people"


def _mark(db: Session, message: dict, sender: int | None, current: set[int]) -> dict:
    # CN-55: someone taken off the team keeps their earlier messages, marked.
    return {**message, "former": bool(sender and sender not in current)}


def _messages(db: Session, conversation: Conversation, viewer: int, topic: ConversationTopic | None) -> list[dict]:
    from src.services.connect import reactions, visibility

    query = visibility.for_viewer(select(ConversationMessage).where(ConversationMessage.conversation_id == conversation.id), db, conversation, viewer)
    query = query.where(ConversationMessage.topic_id == topic.id) if topic else query.where(col(ConversationMessage.topic_id).is_(None))
    rows = db.exec(query.order_by(col(ConversationMessage.creation_date), col(ConversationMessage.id))).all()
    cache: dict = {chats.REACTIONS: reactions.prefetch(db, [int(message.id) for message in rows])}  # type: ignore[arg-type]
    learner = learner_of(conversation)
    current = {learner, *member_ids(db, learner)}
    return [_mark(db, chats._message_dict(db, message, viewer, cache), message.sender_user_id, current) for message in rows]


def _topic_row(db: Session, conversation: Conversation, member: ConversationMember, topic: ConversationTopic, learner_id: int) -> dict:
    viewer = member.user_id
    rows = db.exec(select(ConversationMessage).where(ConversationMessage.conversation_id == conversation.id, ConversationMessage.topic_id == topic.id)
                   .order_by(col(ConversationMessage.creation_date), col(ConversationMessage.id))).all()
    latest = rows[-1] if rows else None
    unread = sum(1 for message in rows if message.sender_user_id != viewer and (not member.last_read_at or message.update_date > member.last_read_at))
    sender = people.person(db, latest.sender_user_id) if latest and latest.sender_user_id else None
    return {
        "topic_uuid": topic.topic_uuid, "title": _shown_title(db, topic, learner_id, viewer), "everyone": topic.everyone, "who": _who(db, topic, learner_id, viewer),
        "people": [people.person(db, user_id) for user_id in _topic_people(db, topic, learner_id)], "count": len(rows), "unread": unread,
        "latest": {"who": sender["name"] if sender else None, "mine": bool(latest and latest.sender_user_id == viewer), "text": chats._message_dict(db, latest, viewer)["preview"] or latest.body} if latest else None,
        "time": latest.creation_date if latest else topic.creation_date,
    }


def thread(db: Session, current_user: PublicUser, conversation_uuid: str) -> dict:
    """The team thread: who's on it, the topics this person reads, and what's said to everyone."""
    conversation, member, learner = _open(db, current_user, conversation_uuid)
    viewer = member.user_id
    topics = [topic for topic in db.exec(select(ConversationTopic).where(ConversationTopic.conversation_id == conversation.id)).all() if _readable(db, topic, learner, viewer)]
    members = [{**person, "label": label(db, learner, user_id)} for user_id in member_ids(db, learner) if (person := people.person(db, user_id))]
    learner_person = people.person(db, learner)
    return {
        "conversation_uuid": conversation.conversation_uuid, "learner": learner_person, "is_learner": viewer == learner, "members": members,
        "title": "Your team" if viewer == learner else f"{(learner_person or {}).get('name', 'Their')}’s team",
        "topics": sorted((_topic_row(db, conversation, member, topic, learner) for topic in topics), key=lambda row: row["time"]),
        "messages": _messages(db, conversation, viewer, None), "can_post": member.status == "active",
        "notice": "Your team thread. Start a topic and pick who’s in it. No school staff here." if viewer == learner else "This team’s thread. No school staff here.",
    }


def topic(db: Session, current_user: PublicUser, conversation_uuid: str, topic_uuid: str) -> dict:
    conversation, member, learner = _open(db, current_user, conversation_uuid)
    found = _find(db, conversation, topic_uuid, learner, member.user_id)
    picked = _topic_people(db, found, learner)
    left_out = [user_id for user_id in member_ids(db, learner) if user_id not in picked]
    names = " and ".join(_names(db, [learner, *picked], member.user_id))
    notice = "Everyone on the team reads this topic." if found.everyone else f"Just {names}." + (f" {' and '.join(_names(db, left_out, member.user_id))} can’t see this topic." if left_out else "")
    return {
        "conversation_uuid": conversation.conversation_uuid, "topic_uuid": found.topic_uuid, "title": _shown_title(db, found, learner, member.user_id), "everyone": found.everyone,
        "people": [people.person(db, user_id) for user_id in picked], "notice": notice,
        "messages": _messages(db, conversation, member.user_id, found), "can_post": member.status == "active",
    }


def _title(title: str) -> str:
    text = " ".join((title or "").split())
    if not text:
        raise HTTPException(status_code=422, detail="Name the topic first")
    return text if len(text) <= TITLE_MAX else text[: TITLE_MAX - 1].rstrip() + "…"


def _new_topic(db: Session, conversation: Conversation, creator: int, title: str | None, picked: list[int], everyone: bool) -> ConversationTopic:
    now = _stamp()
    found = ConversationTopic(topic_uuid=f"topic_{uuid4()}", conversation_id=int(conversation.id), title=_title(title) if title is not None else "", created_by_user_id=creator,  # type: ignore[arg-type]
                              everyone=everyone, creation_date=now, update_date=now)
    db.add(found)
    db.flush()
    for user_id in ([] if everyone else picked):
        db.add(ConversationTopicMember(topic_id=int(found.id), user_id=user_id, creation_date=now, update_date=now))  # type: ignore[arg-type]
    db.flush()
    return found


def start_topic(db: Session, current_user: PublicUser, conversation_uuid: str, title: str, member_uuids: list[str]) -> dict:
    """The learner starts a topic and picks who's in it (CN-52). Only the learner starts topics, with people on their team."""
    conversation, _, learner = _open(db, current_user, conversation_uuid)
    if int(current_user.id) != learner:  # type: ignore[arg-type]
        raise HTTPException(status_code=403, detail="The learner starts topics on their team")
    team = member_ids(db, learner)
    picked = []
    for user_uuid in dict.fromkeys(member_uuids):
        user = db.exec(select(User).where(User.user_uuid == user_uuid)).first()
        if not user or int(user.id) not in team:  # type: ignore[arg-type]
            raise HTTPException(status_code=422, detail="Pick people on your team")
        picked.append(int(user.id))  # type: ignore[arg-type]
    if not picked:
        raise HTTPException(status_code=422, detail="Pick who’s in it")
    found = _new_topic(db, conversation, learner, title, picked, everyone=set(picked) == set(team) and len(team) > 1)
    db.commit()
    return topic(db, current_user, conversation_uuid, found.topic_uuid)


def post(db: Session, current_user: PublicUser, conversation_uuid: str, body: str, topic_uuid: str | None = None) -> dict:
    """A message to everyone on the team, or in a topic this person reads."""
    conversation, member, learner = _open(db, current_user, conversation_uuid)
    found = _find(db, conversation, topic_uuid, learner, member.user_id) if topic_uuid else None
    sent = chats.send(db, current_user, conversation_uuid, body, topic_id=found.id if found else None)
    if found:
        message = db.exec(select(ConversationMessage).where(ConversationMessage.message_uuid == sent["message_uuid"])).one()
        message.topic_id, found.update_date = found.id, message.creation_date
        db.add(message)
        db.add(found)
        db.commit()
    return {**sent, "topic_uuid": found.topic_uuid if found else None}


def with_member(db: Session, current_user: PublicUser, user_uuid: str) -> dict:
    """Talk with one person on a team: the topic with just them in the learner's team thread (CN-52), never a direct thread."""
    other = db.exec(select(User).where(User.user_uuid == user_uuid)).first()
    me = int(current_user.id)  # type: ignore[arg-type]
    if not other:
        raise HTTPException(status_code=404, detail="Person not found")
    if on_team(db, me, int(other.id)):  # type: ignore[arg-type]
        learner, member = me, int(other.id)  # type: ignore[arg-type]
    elif on_team(db, int(other.id), me):  # type: ignore[arg-type]
        learner, member = int(other.id), me  # type: ignore[arg-type]
    else:
        raise HTTPException(status_code=404, detail="They aren't on your team")
    conversation = thread_for(db, learner)
    assert conversation
    mine = select(ConversationTopicMember.topic_id).where(ConversationTopicMember.user_id == member)
    candidates = db.exec(select(ConversationTopic).where(ConversationTopic.conversation_id == conversation.id, ConversationTopic.everyone == False, col(ConversationTopic.id).in_(mine))).all()  # noqa: E712
    found = next((item for item in candidates if not item.title and _topic_people(db, item, learner) == [member]), None)
    if not found:
        found = _new_topic(db, conversation, learner, None, [member], everyone=False)
    db.commit()
    return {"conversation_uuid": conversation.conversation_uuid, "topic_uuid": found.topic_uuid}
