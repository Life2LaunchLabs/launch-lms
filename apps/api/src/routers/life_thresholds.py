"""Thresholds (PL-13): the learner's own threshold out of each phase, and a read-only view for the people they share
their phases with (TR-18). Mounted under /life next to the life plan."""

from fastapi import APIRouter, Depends
from sqlmodel import Session

from src.core.events.database import get_db_session
from src.db.users import PublicUser
from src.security.auth import get_current_user
from src.services.life_plans import threshold_compare as compare
from src.services.life_plans import thresholds as service

router = APIRouter()
BASE = "/plan/thresholds/{phase_id}"


@router.get(BASE)
def api_threshold(phase_id: str, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return service.get(db, user, phase_id)


@router.get("/shared/{user_uuid}/thresholds/{phase_id}")
def api_shared_threshold(user_uuid: str, phase_id: str, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    """Someone's threshold, read-only, when they share their phases with this person (TR-18)."""
    return service.shared(db, user, user_uuid, phase_id)


@router.get("/plan/thresholds")
def api_threshold_markers(db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    """The section each of the learner's thresholds is in, for the map's branch markers (TR-20)."""
    return {"sections": service.markers(db, int(user.id))}  # type: ignore[arg-type]


@router.post(BASE + "/check-ins")
def api_check_in(phase_id: str, body: service.CheckInBody, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return service.check_in(db, user, phase_id, body)


@router.post(BASE + "/questions")
def api_add_question(phase_id: str, body: service.QuestionBody, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return service.add_question(db, user, phase_id, body)


@router.put(BASE + "/questions/{question_id}")
def api_answer_question(phase_id: str, question_id: str, body: service.AnswerBody, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return service.answer_question(db, user, phase_id, question_id, body)


@router.delete(BASE + "/questions/{question_id}")
def api_remove_question(phase_id: str, question_id: str, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return service.remove_question(db, user, phase_id, question_id)


@router.post(BASE + "/unlock")
def api_unlock(phase_id: str, body: service.SectionBody, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return service.unlock(db, user, phase_id, body)


@router.post(BASE + "/open-at")
def api_open_at(phase_id: str, body: service.OpenAtBody, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return service.open_at(db, user, phase_id, body)


@router.post(BASE + "/explained")
def api_explained(phase_id: str, body: service.ExplainedBody, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return service.explained(db, user, phase_id, body)


@router.put(BASE + "/choice")
def api_choose(phase_id: str, body: service.ChoiceBody, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return service.choose(db, user, phase_id, body)


@router.put(BASE + "/set-aside")
def api_set_aside(phase_id: str, body: service.SetAsideBody, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return service.set_aside(db, user, phase_id, body)


@router.post(BASE + "/goals")
def api_add_goal(phase_id: str, body: service.GoalBody, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return service.add_goal(db, user, phase_id, body)


@router.delete(BASE + "/goals/{goal_uuid}")
def api_remove_goal(phase_id: str, goal_uuid: str, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return service.remove_goal(db, user, phase_id, goal_uuid)


@router.put(BASE + "/look-back")
def api_look_back(phase_id: str, body: service.LookBackBody, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return service.look_back(db, user, phase_id, body)


# The comparison at the fork (PL-14): values, ratings, notes and what it takes to get in (TR-21, TR-22).
@router.put(BASE + "/values")
def api_compare_values(phase_id: str, body: compare.ValuesBody, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return compare.set_values(db, user, phase_id, body)


@router.put(BASE + "/ratings")
def api_compare_rate(phase_id: str, body: compare.RatingBody, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return compare.rate(db, user, phase_id, body)


@router.put(BASE + "/notes")
def api_compare_note(phase_id: str, body: compare.OptionTextBody, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return compare.note(db, user, phase_id, body)


@router.put(BASE + "/getting-in")
def api_compare_getting_in(phase_id: str, body: compare.OptionTextBody, db: Session = Depends(get_db_session), user: PublicUser = Depends(get_current_user)):
    return compare.getting_in(db, user, phase_id, body)
