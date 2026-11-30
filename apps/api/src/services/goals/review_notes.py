"""Where grading notes go (CN-103): the note to the learner reaches the Main thread of their plan thread, on
the step (it rides on the review's progress card), and a staff note goes to that learner's Staff notes room,
on the step, where only staff on the plan and the organization's admins read it (CN-111, CN-112)."""

from __future__ import annotations

from fastapi import HTTPException
from sqlmodel import Session, col, select

from src.db.conversations import Conversation, ConversationMessage, ConversationMessageRef
from src.db.goals import Goal, GoalStep, StepProgress
from src.db.users import PublicUser, User
from src.services.connect import chats, rooms, workspace


def plan_thread(db: Session, goal: Goal) -> Conversation | None:
    """The learner's plan thread, started if it isn't yet, so a review's note always has somewhere to land."""
    return workspace.chat_for_goal(db, goal)


def add(db: Session, current_user: PublicUser, goal: Goal, step: GoalStep, message: str) -> None:
    conversation = plan_thread(db, goal)
    if not conversation:
        raise HTTPException(status_code=409, detail="This plan has no thread to keep staff notes in")
    chats.send(db, current_user, conversation.conversation_uuid, message[:2000], scope={"goal_uuid": goal.goal_uuid, "step_uuid": step.step_uuid}, room=rooms.STAFF)


def on_step(db: Session, goal: Goal, step: GoalStep, progress: StepProgress | None, person) -> list[dict]:
    """A step's staff notes: older ones kept on the step, then the Staff notes room's messages about it."""
    notes = [{**note, "author": person(db.get(User, note.get("user_id")) if note.get("user_id") else None)} for note in (progress.staff_notes if progress else None) or []]
    conversation = workspace.chat_for_goal(db, goal, create=False)
    if not conversation:
        return notes
    messages = db.exec(select(ConversationMessage).join(ConversationMessageRef, col(ConversationMessageRef.message_id) == ConversationMessage.id)
                       .where(ConversationMessage.conversation_id == conversation.id, ConversationMessage.visibility == rooms.STAFF, ConversationMessage.kind == "text",
                              ConversationMessageRef.goal_id == goal.id, ConversationMessageRef.step_uuid == step.step_uuid)
                       .order_by(col(ConversationMessage.creation_date))).all()
    return notes + [{"note_uuid": item.message_uuid, "user_id": item.sender_user_id, "message": item.body, "created_at": item.creation_date,
                     "author": person(db.get(User, item.sender_user_id) if item.sender_user_id else None)} for item in {message.id: message for message in messages}.values()]
