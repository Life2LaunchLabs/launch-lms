"""Live goals, for learners and staff."""

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlmodel import Session

from src.core.events.database import get_db_session
from src.db.goals import (
    GoalCreate,
    GoalUpdate,
    StageCreate,
    StageUpdate,
    StepCreate,
    StepEntryCreate,
    StepEntryUpdate,
    StepMove,
    StepNote,
    StepStatusChange,
    StepSubmission,
    StepUpdate,
)
from src.db.users import PublicUser
from src.services.goals.portfolio_steps import PortfolioItemsHidden
from src.services.goals.types.resources import StepResourceVisit
from src.security.auth import get_current_user
from src.services.goals import entries, goals as service, schedule, stage_finish, step_portfolio, structure

router = APIRouter()


class GoalResponse(BaseModel):
    accept: bool


class StageOrder(BaseModel):
    stage_uuids: list[str]


class CurrentStage(BaseModel):
    stage_uuid: str


@router.get("")
def api_my_goals(include_finished: bool = True, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return service.list_my_goals(db, user, include_finished)


@router.post("")
def api_create_goal(payload: GoalCreate, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return service.create_personal_goal(db, user, payload)


@router.get("/{goal_uuid}")
def api_goal(goal_uuid: str, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return service.get_goal(db, user, goal_uuid)


@router.patch("/{goal_uuid}")
def api_update_goal(goal_uuid: str, payload: GoalUpdate, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return service.update_goal(db, user, goal_uuid, payload)


@router.post("/{goal_uuid}/respond")
def api_respond(goal_uuid: str, payload: GoalResponse, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return service.respond(db, user, goal_uuid, payload.accept)


@router.post("/{goal_uuid}/stages")
def api_add_stage(goal_uuid: str, payload: StageCreate, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return structure.add_stage(db, user, goal_uuid, payload)


@router.put("/{goal_uuid}/stages/order")
def api_reorder_stages(goal_uuid: str, payload: StageOrder, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return structure.reorder_stages(db, user, goal_uuid, payload.stage_uuids)


@router.put("/{goal_uuid}/stages/current")
def api_set_current_stage(goal_uuid: str, payload: CurrentStage, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    goal = schedule.set_current_stage(db, user, goal_uuid, payload.stage_uuid)
    return service.goal_dict(db, goal, user.id)


@router.patch("/{goal_uuid}/stages/{stage_uuid}")
def api_update_stage(goal_uuid: str, stage_uuid: str, payload: StageUpdate, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return structure.update_stage(db, user, goal_uuid, stage_uuid, payload)


@router.delete("/{goal_uuid}/stages/{stage_uuid}")
def api_delete_stage(goal_uuid: str, stage_uuid: str, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return structure.delete_stage(db, user, goal_uuid, stage_uuid)


@router.post("/{goal_uuid}/stages/{stage_uuid}/finish")
def api_finish_stage(goal_uuid: str, stage_uuid: str, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    """Finishes a stage once every step in it is done, and returns its celebration (PN-40, PN-41)."""
    return stage_finish.finish(db, user, goal_uuid, stage_uuid)


@router.get("/{goal_uuid}/stages/{stage_uuid}/finish")
def api_finished_stage(goal_uuid: str, stage_uuid: str, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    """A finished stage's celebration again (PN-41)."""
    return stage_finish.show(db, user, goal_uuid, stage_uuid)


@router.post("/{goal_uuid}/steps")
def api_add_step(goal_uuid: str, payload: StepCreate, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return structure.add_step(db, user, goal_uuid, payload)


@router.patch("/{goal_uuid}/steps/{step_uuid}")
def api_update_step(goal_uuid: str, step_uuid: str, payload: StepUpdate, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return structure.update_step(db, user, goal_uuid, step_uuid, payload)


@router.put("/{goal_uuid}/steps/{step_uuid}/move")
def api_move_step(goal_uuid: str, step_uuid: str, payload: StepMove, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return structure.move_step(db, user, goal_uuid, step_uuid, payload)


@router.delete("/{goal_uuid}/steps/{step_uuid}")
def api_delete_step(goal_uuid: str, step_uuid: str, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return structure.delete_step(db, user, goal_uuid, step_uuid)


@router.put("/{goal_uuid}/steps/{step_uuid}/status")
def api_step_status(goal_uuid: str, step_uuid: str, payload: StepStatusChange, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return service.change_status(db, user, goal_uuid, step_uuid, payload)


@router.put("/{goal_uuid}/steps/{step_uuid}/submission")
def api_step_submission(goal_uuid: str, step_uuid: str, payload: StepSubmission, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return service.save_submission(db, user, goal_uuid, step_uuid, payload)


@router.put("/{goal_uuid}/steps/{step_uuid}/note")
def api_step_note(goal_uuid: str, step_uuid: str, payload: StepNote, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return service.save_note(db, user, goal_uuid, step_uuid, payload)


@router.put("/{goal_uuid}/steps/{step_uuid}/portfolio-hidden")
def api_step_portfolio_hidden(goal_uuid: str, step_uuid: str, payload: PortfolioItemsHidden, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return service.hide_portfolio_items(db, user, goal_uuid, step_uuid, payload)


@router.post("/{goal_uuid}/steps/{step_uuid}/start-plan")
def api_step_start_plan(goal_uuid: str, step_uuid: str, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    """Get started on the plan a Complete… step sends the learner to (PB-36)."""
    from src.services.goals import complete_steps

    return complete_steps.start_plan(db, user, goal_uuid, step_uuid)


@router.post("/{goal_uuid}/steps/{step_uuid}/entries")
def api_add_entry(goal_uuid: str, step_uuid: str, payload: StepEntryCreate, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return entries.add_entry(db, user, goal_uuid, step_uuid, payload)


@router.patch("/{goal_uuid}/steps/{step_uuid}/entries/{entry_uuid}")
def api_update_entry(goal_uuid: str, step_uuid: str, entry_uuid: str, payload: StepEntryUpdate, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return entries.update_entry(db, user, goal_uuid, step_uuid, entry_uuid, payload)


@router.delete("/{goal_uuid}/steps/{step_uuid}/entries/{entry_uuid}")
def api_delete_entry(goal_uuid: str, step_uuid: str, entry_uuid: str, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return entries.delete_entry(db, user, goal_uuid, step_uuid, entry_uuid)


@router.post("/{goal_uuid}/steps/{step_uuid}/resources/{resource_uuid}")
def api_visit_resource(goal_uuid: str, step_uuid: str, resource_uuid: str, payload: StepResourceVisit, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    """A Resources step: the learner opened one of its resources (``opened``) or saved their note on it."""
    return entries.visit_resource(db, user, goal_uuid, step_uuid, resource_uuid, payload)


class LookAtOpen(BaseModel):
    url: str = Field(max_length=4000)


@router.post("/{goal_uuid}/steps/{step_uuid}/look-at/open")
def api_open_look_at(goal_uuid: str, step_uuid: str, payload: LookAtOpen, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    """The learner opened one of a step's links to look at (PB-08), so staff can see it."""
    return entries.open_look_at_link(db, user, goal_uuid, step_uuid, payload.url)


@router.get("/{goal_uuid}/steps/{step_uuid}/activity")
def api_step_activity(goal_uuid: str, step_uuid: str, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    """The activity a step plays, with its pages and the subject's run (null until started)."""
    from src.services.goals.activity_view import step_activity

    return step_activity(db, user, goal_uuid, step_uuid)


@router.post("/{goal_uuid}/steps/{step_uuid}/activity")
def api_start_activity(goal_uuid: str, step_uuid: str, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return service.start_activity(db, user, goal_uuid, step_uuid)


@router.post("/{goal_uuid}/steps/{step_uuid}/keep-result")
def api_keep_builtin_result(goal_uuid: str, step_uuid: str, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    """Keep it (PN-79): the learner's saved result from a built-in activity completes its step."""
    from src.services.goals.builtin_results import keep

    return keep(db, user, goal_uuid, step_uuid)


@router.get("/{goal_uuid}/steps/{step_uuid}/portfolio")
def api_step_portfolio_draft(goal_uuid: str, step_uuid: str, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    """What adding a done step to the learner's portfolio starts from, and where it went (PN-31, PN-32, PN-34)."""
    return step_portfolio.draft(db, user, goal_uuid, step_uuid)


@router.post("/{goal_uuid}/steps/{step_uuid}/portfolio")
def api_step_portfolio_send(goal_uuid: str, step_uuid: str, payload: step_portfolio.StepPortfolioSend, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    """Saves a done step into a new or existing project or experience; never publishes anything (PN-33, PN-35)."""
    return step_portfolio.send(db, user, goal_uuid, step_uuid, payload)
