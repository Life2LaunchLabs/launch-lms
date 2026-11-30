"""Staff-only messages: who reads them, and keeping them from everyone else.

Any message in an assignment's threads can be marked staff only: in a learner's chat with the
organization, or in a group assignment's chat with the whole group. Staff (the organization's
admins and staff) read them as part of the thread; learners and the helpers on their plans never
see them anywhere: not in the thread, its counts, unread badges, previews or notifications.
"""

from __future__ import annotations

from sqlmodel import Session

from src.db.conversations import Conversation, ConversationMessage
from src.services.school import roles as school_roles

ALL, STAFF, TEAM = "all", "staff", "team"
# Chats with a staff side: a learner's chat with the organization, and an assignment's group chat.
STAFF_KINDS = ("school", "cohort")
AUDIENCES = ("all", "learner", "staff")


def _student(conversation: Conversation) -> int | None:
    parts = (conversation.direct_key or "").split(":")
    return int(parts[2]) if conversation.kind == "school" and len(parts) == 3 and parts[2].isdigit() else None


def sees_staff(db: Session, conversation: Conversation, user_id: int | None) -> bool:
    """Whether this person reads the chat's staff-only messages: its organization's staff, never its learner.

    In a plan thread: whether they read its Staff notes room (staff on the plan and admins, services/connect/rooms.py).
    """
    from src.services.connect import rooms

    if conversation.kind == rooms.GOAL:
        return rooms.can_read(db, conversation, user_id, rooms.STAFF)
    if not user_id or conversation.kind not in STAFF_KINDS or not conversation.org_id or user_id == _student(conversation):
        return False
    return school_roles.is_staff(db, int(conversation.org_id), int(user_id))


def for_viewer(query, db: Session, conversation: Conversation, user_id: int | None, room: str | None = None):
    """A message query narrowed to what this person may read: in a plan thread, the rooms they read and from when (CN-05, CN-32)."""
    from src.services.connect import rooms

    goal = rooms.goal_of(db, conversation)
    if goal:
        return rooms.narrow(query, db, conversation, goal, user_id, room)
    if conversation.kind == "team":
        # A learner's team thread: each topic only for the people in it (CN-52). Nothing in it is staff only.
        from src.services.connect import team_thread

        return team_thread.narrow(query, db, conversation, user_id)
    if conversation.kind == "school":
        query = private_topics(query, conversation, user_id)
    if room == STAFF:
        return query.where(ConversationMessage.visibility == STAFF) if sees_staff(db, conversation, user_id) else query.where(ConversationMessage.visibility == "__none__")
    if conversation.kind == "cohort" and not sees_staff(db, conversation, user_id):
        # A group thread: learners read posts to the whole group and their own replies to staff (CN-92).
        from src.services.connect import group_thread

        return group_thread.narrow_for_learner(query, user_id)
    if room == ALL:
        return query.where(ConversationMessage.visibility.in_([ALL, "reply"])) if conversation.kind == "cohort" else query.where(ConversationMessage.visibility == ALL)  # type: ignore[attr-defined]
    return query if sees_staff(db, conversation, user_id) else query.where(ConversationMessage.visibility == ALL)


def private_topics(query, conversation: Conversation, user_id: int | None):
    """In an inbox: a topic only for some people (a staff member's earlier direct chat with the learner, C-1) is for them alone (CN-05)."""
    from sqlmodel import col, select

    from src.db.conversations import ConversationTopic, ConversationTopicMember

    if user_id and user_id == _student(conversation):
        return query
    mine = select(ConversationTopicMember.topic_id).where(ConversationTopicMember.user_id == (user_id or 0))
    hidden = select(ConversationTopic.id).where(ConversationTopic.conversation_id == conversation.id, ConversationTopic.everyone == False, col(ConversationTopic.id).not_in(mine))  # noqa: E712
    return query.where(col(ConversationMessage.topic_id).is_(None) | col(ConversationMessage.topic_id).not_in(hidden))


def for_audience(query, audience: str | None):
    """All messages, the ones learners see, or staff-only ones."""
    if audience == "learner":
        return query.where(ConversationMessage.visibility == ALL)
    if audience == "staff":
        return query.where(ConversationMessage.visibility == STAFF)
    return query
