"""Move chats from before v0.12.0 into the threads they belong to now (C-1), once, for migration m2c8t4h6r1v3.

Where each kind of old chat goes:

- A learner's chat with an organization (its inbox now): messages about one of its plans move to that plan's
  thread, staff-only ones into its Staff notes room and the rest into its Main thread. Messages about no plan
  stay where they are, which the inbox shows as Earlier messages (staff-only ones stay staff only).
- A group assignment's chat already is its group thread: nothing moves.
- A learner's direct chat with someone on their team becomes a topic called Earlier messages in the learner's
  team thread, for that member only.
- A staff member's direct chat with a learner becomes a topic called Earlier messages in the learner's inbox
  with that organization, for the two of them only.

Readers stay as they were when each message was sent (CN-05): a moved message never becomes readable by
someone who couldn't read it. In a plan thread, someone who could read the old chat reads its moved messages
from when they joined it, and anyone else only reads what's sent after they got the room. The Earlier messages
topics are for the people of the old chat only (ConversationTopic.everyone is false).

``run(db)`` is a dry run that only counts; ``run(db, apply=True)`` moves. Both return the counts per destination.
"""

from __future__ import annotations

from collections import Counter
from uuid import uuid4

from sqlmodel import Session, col, select

from src.db.conversations import (Conversation, ConversationMember, ConversationMessage, ConversationMessageRef, ConversationReport,
                                  ConversationTopic, ConversationTopicMember)
from src.db.goals import Goal
from src.services.connect import rooms, team_thread, workspace
from src.services.goals.sharing_roles import _stamp
from src.services.school import chats as school_chats

EARLIER = "Earlier messages"


def _plan_of(db: Session, message: ConversationMessage, org_id: int | None) -> Goal | None:
    """The organization's plan a message is about, if any."""
    for goal_id in db.exec(select(ConversationMessageRef.goal_id).where(ConversationMessageRef.message_id == message.id, col(ConversationMessageRef.goal_id).is_not(None))).all():
        goal = db.get(Goal, goal_id)
        if goal and goal.org_id == org_id and rooms.external(goal):
            return goal
    return None


def _move(db: Session, message: ConversationMessage, conversation: Conversation, topic: ConversationTopic | None = None) -> None:
    for ref in db.exec(select(ConversationMessageRef).where(ConversationMessageRef.message_id == message.id)).all():
        ref.conversation_id = int(conversation.id)  # type: ignore[arg-type]
        db.add(ref)
    for report in db.exec(select(ConversationReport).where(ConversationReport.message_id == message.id)).all():
        report.conversation_id = conversation.id
        db.add(report)
    message.conversation_id = int(conversation.id)  # type: ignore[arg-type]
    message.topic_id = topic.id if topic else None
    db.add(message)
    if (conversation.last_message_at or "") < message.creation_date:
        conversation.last_message_at = message.creation_date
        db.add(conversation)


def _keep_readers(db: Session, old: Conversation, thread: Conversation, moved: dict[str, str]) -> None:
    """Whoever read the old chat reads the messages moved into each room from when they joined it, never earlier (CN-05)."""
    joined = {member.user_id: member.creation_date for member in db.exec(select(ConversationMember).where(ConversationMember.conversation_id == old.id)).all()}
    for member in db.exec(select(ConversationMember).where(ConversationMember.conversation_id == thread.id, col(ConversationMember.user_id).in_(list(joined) or [0]))).all():
        if member.room_since is None:
            continue
        since = dict(member.room_since)
        for room in moved:
            if room in since and since[room] is not None and joined[member.user_id] < since[room]:
                since[room] = joined[member.user_id]
        if since != member.room_since:
            member.room_since = since
            db.add(member)


def _topic(db: Session, conversation: Conversation, members: list[int], creator: int) -> ConversationTopic:
    now = _stamp()
    topic = ConversationTopic(topic_uuid=f"topic_{uuid4()}", conversation_id=int(conversation.id), title=EARLIER, created_by_user_id=creator, everyone=False,  # type: ignore[arg-type]
                              creation_date=now, update_date=now)
    db.add(topic)
    db.flush()
    for user_id in members:
        db.add(ConversationTopicMember(topic_id=int(topic.id), user_id=user_id, creation_date=now, update_date=now))  # type: ignore[arg-type]
    db.flush()
    return topic


def _inboxes(db: Session, counts: Counter, apply: bool) -> None:
    for old in db.exec(select(Conversation).where(Conversation.kind == school_chats.SCHOOL)).all():
        moved: dict[int, tuple[Conversation, dict[str, str]]] = {}
        messages = db.exec(select(ConversationMessage).where(ConversationMessage.conversation_id == old.id).order_by(col(ConversationMessage.creation_date))).all()
        for message in messages:
            goal = _plan_of(db, message, old.org_id)
            thread = workspace.chat_for_goal(db, goal, create=apply) if goal else None
            if not goal or (apply and not thread):
                counts["inbox_staff_only" if message.visibility == rooms.STAFF else "inbox_earlier_messages"] += 1
                continue
            room = rooms.STAFF if message.visibility == rooms.STAFF else rooms.MAIN
            counts["plan_thread_staff_notes" if room == rooms.STAFF else "plan_thread_main"] += 1
            if apply and thread:
                _move(db, message, thread)
                rooms_moved = moved.setdefault(int(thread.id), (thread, {}))[1]  # type: ignore[arg-type]
                rooms_moved.setdefault(room, message.creation_date)
        for thread, rooms_moved in moved.values():
            _keep_readers(db, old, thread, rooms_moved)


def _groups(db: Session, counts: Counter) -> None:
    for message in db.exec(select(ConversationMessage.visibility).join(Conversation, col(Conversation.id) == ConversationMessage.conversation_id).where(Conversation.kind == "cohort")).all():
        counts["group_thread_staff_only" if message == rooms.STAFF else "group_thread"] += 1


def _directs(db: Session, counts: Counter, apply: bool) -> None:
    for old in db.exec(select(Conversation).where(Conversation.kind == "direct")).all():
        parts = (old.direct_key or "").split(":")
        if len(parts) != 2 or not all(part.isdigit() for part in parts):
            continue
        a, b = int(parts[0]), int(parts[1])
        messages = db.exec(select(ConversationMessage).where(ConversationMessage.conversation_id == old.id).order_by(col(ConversationMessage.creation_date))).all()
        if not messages:
            continue
        learner = a if team_thread.on_team(db, a, b) else b if team_thread.on_team(db, b, a) else None
        relation = None if learner else school_chats.relation(db, a, b)
        if learner:
            counts["team_thread_topic"] += len(messages)
            if apply:
                thread = team_thread.thread_for(db, learner)
                topic = _topic(db, thread, [b if learner == a else a], learner)  # type: ignore[arg-type]
                for message in messages:
                    _move(db, message, thread, topic)  # type: ignore[arg-type]
        elif relation:
            org_id, student = relation
            counts["inbox_topic"] += len(messages)
            if apply:
                inbox = school_chats.school_chat(db, org_id, student)
                topic = _topic(db, inbox, [a, b], student)
                for message in messages:
                    _move(db, message, inbox, topic)
        else:
            counts["direct_kept"] += len(messages)
            continue
        if apply:
            db.flush()
            db.delete(old)
    db.flush()


def run(db: Session, apply: bool = False) -> dict[str, int]:
    """Count (or, with apply, move) every old chat's messages into where they go now, by destination."""
    counts: Counter = Counter()
    _inboxes(db, counts, apply)
    _groups(db, counts)
    _directs(db, counts, apply)
    if apply:
        db.flush()
    return dict(sorted(counts.items()))
