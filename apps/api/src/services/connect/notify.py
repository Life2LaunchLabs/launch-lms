"""Emails about threads (TH-6): unread messages (CN-130) and a learner's finished steps for their team (CN-131).

A message is queued for each person in the thread who can read it when it's sent, and checked again
when the email goes: by then it may have been read, or moved into a topic or room the person can't
read. An email never shows a message from a room the person can't read (CN-133): not My team,
Staff notes, Staff only or someone else's inbox topic.
"""

from __future__ import annotations

import html
import logging
from typing import TYPE_CHECKING

from sqlmodel import Session, select

from src.db.conversations import Conversation, ConversationMember, ConversationMessage
from src.services.notifications.outbox import notify

if TYPE_CHECKING:
    from src.db.goals import Goal, GoalStep
    from src.db.notifications import NotificationEvent

EXCERPT = 140
logger = logging.getLogger(__name__)


def readable(db: Session, conversation: Conversation, message: ConversationMessage, user_id: int) -> bool:
    """Whether this person may read this message in the thread, by the thread's own rules."""
    from src.services.connect import visibility

    query = select(ConversationMessage.id).where(ConversationMessage.id == message.id)
    return db.exec(visibility.for_viewer(query, db, conversation, user_id)).first() is not None


def queue_message(db: Session, conversation: Conversation, message: ConversationMessage) -> None:
    """Called when a message is sent: one notification for each other person in the thread who can read it."""
    if message.kind != "text" or not message.sender_user_id or (message.card or {}).get("type") == "group_post":
        # A group post's copies in each plan thread: the group thread's own email already covers it.
        return
    try:
        with db.begin_nested():
            members = db.exec(select(ConversationMember).where(
                ConversationMember.conversation_id == conversation.id, ConversationMember.status == "active",
                ConversationMember.user_id != message.sender_user_id,
            )).all()
            readers = [int(member.user_id) for member in members if readable(db, conversation, message, int(member.user_id))]
    except Exception:
        # A notification problem never blocks sending the message.
        logger.exception("Could not queue emails for message %s", message.message_uuid)
        return
    for user_id in readers:
        notify(db, "message_unread", user_id, org_id=conversation.org_id, actor_user_id=message.sender_user_id,
               data={"conversation_uuid": conversation.conversation_uuid, "message_uuid": message.message_uuid})


def _found(db: Session, event: NotificationEvent) -> tuple[Conversation, ConversationMessage] | None:
    message = db.exec(select(ConversationMessage).where(ConversationMessage.message_uuid == event.data.get("message_uuid"))).first()
    conversation = db.get(Conversation, message.conversation_id) if message else None
    return (conversation, message) if conversation and message else None


def still_unread(db: Session, event: NotificationEvent) -> bool:
    """Worth an email only if it's still there, still theirs to read (CN-133), and not read yet."""
    found = _found(db, event)
    if not found:
        return False
    conversation, message = found
    member = db.exec(select(ConversationMember).where(
        ConversationMember.conversation_id == conversation.id, ConversationMember.user_id == event.recipient_user_id,
    )).first()
    if not member or member.status != "active" or not readable(db, conversation, message, int(event.recipient_user_id)):
        return False
    if _mentions(db, message, int(event.recipient_user_id)):
        # They're told they were mentioned instead (CN-123), so not twice.
        return False
    return member.last_read_at is None or member.last_read_at < message.update_date


def _mentions(db: Session, message: ConversationMessage, user_id: int) -> bool:
    from src.db.users import User

    uuids = [ref.get("user_uuid") for ref in message.refs or [] if ref.get("kind") == "user"]
    return bool(uuids) and db.exec(select(User.id).where(User.id == user_id, User.user_uuid.in_(uuids))).first() is not None  # type: ignore[attr-defined]


def still_mentioned(db: Session, event: NotificationEvent) -> bool:
    """A mention is worth an email only while the message still names them and they can still read it (CN-121)."""
    found = _found(db, event)
    if not found:
        return False
    conversation, message = found
    from src.services.connect import rooms

    member = db.exec(select(ConversationMember).where(
        ConversationMember.conversation_id == conversation.id, ConversationMember.user_id == event.recipient_user_id,
    )).first()
    if conversation.kind != rooms.GOAL and (not member or member.status != "active"):
        return False
    return _mentions(db, message, int(event.recipient_user_id)) and readable(db, conversation, message, int(event.recipient_user_id))


def render_mention(db: Session, event: NotificationEvent) -> tuple[str, str, str, str]:
    """(line, path, link label, subject) for a mention: who, where, what they wrote, and a link to the message in its room."""
    from src.services.connect import home, mentions, people, workspace

    found = _found(db, event)
    if not found:
        return "Someone mentioned you.", "/connect", "Open Connect", "You were mentioned"
    conversation, message = found
    title = home.context(db, conversation, int(event.recipient_user_id)).get("title") or "a thread"
    who = (people.person(db, message.sender_user_id) or {}).get("name") or "Someone"
    text = " ".join(workspace.plain(db, message.body or "", message.refs, int(event.recipient_user_id)).split())
    text = text if len(text) <= EXCERPT else text[: EXCERPT - 1].rstrip() + "…"
    line = (f"{html.escape(who)} mentioned you in <b>{html.escape(title)}</b>:<br>"
            f"<span style=\"color:#555\">“{html.escape(text)}”</span>")
    return line, mentions.link(conversation, message), "See the message", f"{who} mentioned you in {title}"


def render_message(db: Session, event: NotificationEvent) -> tuple[str, str, str, str]:
    """(line, path on the org's site, link label, subject) for an unread message, checked readable just before (still_unread)."""
    from src.services.connect import home, people

    found = _found(db, event)
    if not found:
        return "You have a new message.", "/connect", "Open Connect", "A new message"
    conversation, message = found
    title = home.context(db, conversation, int(event.recipient_user_id)).get("title") or "a thread"
    who = (people.person(db, message.sender_user_id) or {}).get("name") or "Someone"
    text = " ".join((message.body or "").split())
    text = text if len(text) <= EXCERPT else text[: EXCERPT - 1].rstrip() + "…"
    line = (f"{html.escape(who)} wrote in <b>{html.escape(title)}</b>:<br>"
            f"<span style=\"color:#555\">“{html.escape(text)}”</span>")
    return line, f"/connect/{conversation.conversation_uuid}", "Reply", f"{who} wrote in {title}"


def on_step_done(db: Session, goal: Goal, step: GoalStep, actor_user_id: int | None) -> None:
    """CN-131: a step on the learner's plan is done (by them, or approved); tell each person on their team who can see this plan."""
    from src.services.connect import people, rooms, team

    learner = rooms.learner_of(goal)
    if not learner:
        return
    try:
        # Like outbox.notify, finding who to tell never blocks finishing the step.
        with db.begin_nested():
            viewers = team.plan_viewers(db, learner, goal)
    except Exception:
        logger.exception("Could not find the team to tell about step %s", step.step_uuid)
        return
    name = (people.person(db, learner) or {}).get("name") or "Someone"
    for user_id in viewers:
        notify(db, "team_step_done", user_id, org_id=goal.org_id, actor_user_id=actor_user_id,
               dedupe_key=f"team_step_done:{step.step_uuid}:{user_id}",
               data={"goal_uuid": goal.goal_uuid, "step_uuid": step.step_uuid, "step_title": step.title, "plan_title": goal.title, "person_name": name})


def still_shared(db: Session, event: NotificationEvent) -> bool:
    """A plan taken off this person since isn't worth an email."""
    from src.db.goals import Goal
    from src.services.connect import rooms, team

    goal = db.exec(select(Goal).where(Goal.goal_uuid == event.data.get("goal_uuid"))).first()
    learner = rooms.learner_of(goal) if goal else None
    return bool(goal and learner and event.recipient_user_id in team.plan_viewers(db, learner, goal))


def render_step(event: NotificationEvent) -> tuple[str, str, str, str]:
    data = event.data
    who, step, plan = data.get("person_name") or "Someone", data.get("step_title") or "a step", data.get("plan_title") or "their plan"
    line = f"{html.escape(who)} finished <b>{html.escape(step)}</b> in <b>{html.escape(plan)}</b>."
    return line, f"/plans/{data.get('goal_uuid')}", "See the plan", f"{who} finished {step}"
