"""A group assignment's group thread (TH-4): how learners reply, and staff posts reaching each learner's own plan thread.

- CN-92: how learners reply is a setting on the assignment (``GoalAssignment.group_replies``). "staff" (the
  default): a learner's reply is read by staff and the learner who wrote it, never by the rest of the
  group. "everyone": the whole group reads it. "staff_post": only staff post.
- CN-93, CN-97: a staff post to the whole group also lands in each learner's plan thread, in its Main thread
  and on the same step, marked as sent to the whole group. So answering once for everyone also answers
  each learner who asked about that step in their own thread.
- CN-98: staff-only messages are the group thread's Staff only room (services/connect/visibility.py).
"""

from __future__ import annotations

from fastapi import HTTPException
from sqlmodel import Session, col, select

from src.db.conversations import Conversation, ConversationMessage
from src.db.goals import Goal, GoalAssignment, GoalStep
from src.db.users import PublicUser
from src.security.org_auth import is_org_admin
from src.services.connect import cohort, visibility

REPLIES = ("staff", "everyone", "staff_post")
REPLY = "reply"  # visibility of a learner's reply read by staff and its writer
GROUP_POST = "group_post"


def mode(assignment: GoalAssignment | None) -> str:
    value = getattr(assignment, "group_replies", None) or "staff"
    return value if value in REPLIES else "staff"


def is_staff(db: Session, assignment: GoalAssignment, user_id: int | None) -> bool:
    return bool(user_id) and (int(user_id) in cohort.staff_ids(db, assignment) or is_org_admin(int(user_id), assignment.org_id, db))


def learner_room(db: Session, conversation: Conversation, user_id: int) -> str | None:
    """Where a learner's message goes in a group thread, or a 403 when only staff post (CN-92). None for staff."""
    assignment = cohort.assignment_of(db, conversation)
    if not assignment or visibility.sees_staff(db, conversation, user_id):
        return None
    chosen = mode(assignment)
    if chosen == "staff_post":
        raise HTTPException(status_code=403, detail="Only staff post in this group’s thread. Ask in your own plan’s thread.")
    return visibility.ALL if chosen == "everyone" else REPLY


def narrow_for_learner(query, user_id: int | None):
    """A learner reads posts to the whole group and their own replies to staff."""
    from sqlalchemy import and_, or_

    return query.where(or_(ConversationMessage.visibility == visibility.ALL,
                           and_(ConversationMessage.visibility == REPLY, ConversationMessage.sender_user_id == user_id) if user_id else False))


def settings(db: Session, current_user: PublicUser, org_id: int, assignment_uuid: str) -> dict:
    assignment = _staff_assignment(db, current_user, org_id, assignment_uuid)
    return {"assignment_uuid": assignment.assignment_uuid, "replies": mode(assignment)}


def set_replies(db: Session, current_user: PublicUser, org_id: int, assignment_uuid: str, value: str) -> dict:
    """CN-92: the assignment's staff (or an admin) choose how learners reply."""
    if value not in REPLIES:
        raise HTTPException(status_code=422, detail="Choose staff, everyone or staff_post")
    assignment = _staff_assignment(db, current_user, org_id, assignment_uuid)
    assignment.group_replies = value
    db.add(assignment)
    db.commit()
    return {"assignment_uuid": assignment.assignment_uuid, "replies": value}


def _staff_assignment(db: Session, current_user: PublicUser, org_id: int, assignment_uuid: str) -> GoalAssignment:
    assignment = db.exec(select(GoalAssignment).where(GoalAssignment.assignment_uuid == assignment_uuid, GoalAssignment.org_id == org_id)).first()
    if not assignment or not assignment.usergroup_id:
        raise HTTPException(status_code=404, detail="Group assignment not found")
    if not is_staff(db, assignment, current_user.id):
        raise HTTPException(status_code=403, detail="Only the assignment’s staff change how its group replies")
    return assignment


def mirror(db: Session, conversation: Conversation, message: ConversationMessage) -> int:
    """CN-97: a staff post to the whole group, copied into each learner's plan thread on the same step. Returns how many."""
    from src.services.connect import chats, rooms, workspace

    assignment = cohort.assignment_of(db, conversation)
    if not assignment or message.visibility != visibility.ALL or not is_staff(db, assignment, message.sender_user_id):
        return 0
    keys = [ref.get("step_uuid") for ref in message.refs or [] if ref.get("cohort") and ref.get("step_uuid")]
    text = workspace.plain(db, message.body, message.refs)
    learners = cohort.learner_ids(db, assignment)
    goals = db.exec(select(Goal).where(Goal.assignment_id == assignment.id, col(Goal.status).in_(cohort.LEARNING))).all()
    copied = 0
    for goal in goals:
        if not goal.subject_user_id or int(goal.subject_user_id) not in learners:
            continue
        thread = workspace.chat_for_goal(db, goal)
        if not thread:
            continue
        step = db.exec(select(GoalStep).where(GoalStep.goal_id == goal.id, GoalStep.template_key == keys[0])).first() if keys else None
        refs = [{"kind": "step", "goal_uuid": goal.goal_uuid, "step_uuid": step.step_uuid}] if step else None
        card = {"type": GROUP_POST, "assignment_uuid": assignment.assignment_uuid, "from_message": message.message_uuid, "group_chat": conversation.conversation_uuid}
        copy = chats.post(db, thread, message.sender_user_id, text, card=card, refs=refs, room=rooms.MAIN)
        workspace.attach(db, copy, [(int(goal.id), step.step_uuid if step else None)])  # type: ignore[arg-type]
        copied += 1
    return copied
