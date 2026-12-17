"""Coach activities: the builder reads and saves a script of beats (CO-6); learners play it as one thread (CO-8)."""

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel
from sqlmodel import Session

from src.core.events.database import get_db_session
from src.db.users import PublicUser
from src.security.auth import get_current_user
from src.services.coach import activity_builder, activity_runs
from src.services.coach.turn_stream import streamed_turn

router = APIRouter()


class ScriptSave(BaseModel):
    script: dict
    title: str | None = None


@router.get("/activities/{activity_uuid}/script")
def get_coach_activity_script(activity_uuid: str, org_id: int, current_user: PublicUser = Depends(get_current_user), db_session: Session = Depends(get_db_session)) -> dict:
    """The draft script, with its answers listed by their question."""
    return activity_builder.get_script(db_session, current_user, org_id, activity_uuid)


@router.put("/activities/{activity_uuid}/script")
def save_coach_activity_script(activity_uuid: str, org_id: int, body: ScriptSave, current_user: PublicUser = Depends(get_current_user), db_session: Session = Depends(get_db_session)) -> dict:
    """Save the draft script; learners get it when the plan is published."""
    return activity_builder.save_script(db_session, current_user, org_id, activity_uuid, body.script, body.title)


@router.get("/plans/{goal_uuid}/steps/{step_uuid}/thread")
def get_coach_activity_thread(goal_uuid: str, step_uuid: str, current_user: PublicUser = Depends(get_current_user), db_session: Session = Depends(get_db_session)) -> dict:
    """A coach activity step's thread and result (CO-8, CH-89): the learner, or staff who can view the plan."""
    return activity_runs.view(db_session, current_user, goal_uuid, step_uuid)


@router.post("/plans/{goal_uuid}/steps/{step_uuid}/thread")
async def act_in_coach_activity_thread(goal_uuid: str, step_uuid: str, body: activity_runs.ThreadAction, current_user: PublicUser = Depends(get_current_user),
                                       db_session: Session = Depends(get_db_session), request: Request = None) -> dict:  # type: ignore[assignment]
    """One thing the learner does in the thread: start, move on, answer, Done, show a card again or say something."""
    return await activity_runs.act(db_session, current_user, goal_uuid, step_uuid, body, request)


@router.post("/plans/{goal_uuid}/steps/{step_uuid}/thread/stream")
async def stream_coach_activity_thread(goal_uuid: str, step_uuid: str, body: activity_runs.ThreadAction, current_user: PublicUser = Depends(get_current_user),
                                       db_session: Session = Depends(get_db_session), request: Request = None):  # type: ignore[assignment]
    """The same, with Coach's words as they're written (DEV-380): NDJSON ending in the thread view."""
    return streamed_turn(lambda: activity_runs.act(db_session, current_user, goal_uuid, step_uuid, body, request))
