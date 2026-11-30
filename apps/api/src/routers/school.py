"""The school side, used from People: the people list (one feed, most relevant first) and profiles, group chats and staff, a student's team, chat and notes, who's waiting, chat reports and the messaging policy."""

from typing import Literal

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlmodel import Session

from src.core.events.database import get_db_session
from src.db.conversations import ChatReportReview
from src.db.learner_support import LearnerSupportUpdate, SupportAnswer
from src.db.organization_config import MessagingPolicy
from src.services.orgs import records_requests, school_records
from src.db.school import GroupStaffSet
from src.db.users import PublicUser
from src.security.auth import get_authenticated_user
from src.services.school import directory, feed, group_chats, messaging, profile, reports, staff, staff_home, support, threads, views

router = APIRouter()
DB = Depends(get_db_session)
USER = Depends(get_authenticated_user)
SCHOOL_RECORDS = Depends(school_records.route_guard)


@router.get("/orgs/{org_id}/groups/{group_id}/staff")
async def list_group_staff(org_id: int, group_id: int, current_user: PublicUser = USER, db_session: Session = DB):
    return staff.list_staff(db_session, current_user, org_id, group_id)


@router.put("/orgs/{org_id}/groups/{group_id}/staff")
async def set_group_staff(org_id: int, group_id: int, payload: GroupStaffSet, current_user: PublicUser = USER, db_session: Session = DB):
    return staff.set_staff(db_session, current_user, org_id, group_id, payload)


@router.delete("/orgs/{org_id}/groups/{group_id}/staff/{user_id}")
async def remove_group_staff(org_id: int, group_id: int, user_id: int, current_user: PublicUser = USER, db_session: Session = DB):
    return staff.remove_staff(db_session, current_user, org_id, group_id, user_id)


@router.get("/orgs/{org_id}/students/{user_id}")
async def student(org_id: int, user_id: int, current_user: PublicUser = USER, db_session: Session = DB):
    return views.student(db_session, current_user, org_id, user_id)


@router.get("/orgs/{org_id}/students/{user_id}/support", dependencies=[SCHOOL_RECORDS])
async def support_status(org_id: int, user_id: int, current_user: PublicUser = USER, db_session: Session = DB):
    """Whether the school supports this learner, without anything else about them."""
    return support.status(db_session, current_user, org_id, user_id)


@router.post("/orgs/{org_id}/students/{user_id}/support", dependencies=[SCHOOL_RECORDS])
async def request_support(org_id: int, user_id: int, current_user: PublicUser = USER, db_session: Session = DB):
    """Ask the learner, with a consent card in their chat with the organization."""
    return support.request(db_session, current_user, org_id, user_id)


@router.put("/orgs/{org_id}/students/{user_id}/support", dependencies=[SCHOOL_RECORDS])
async def update_support(org_id: int, user_id: int, payload: LearnerSupportUpdate, current_user: PublicUser = USER, db_session: Session = DB):
    return support.update(db_session, current_user, org_id, user_id, payload)


@router.delete("/orgs/{org_id}/students/{user_id}/support", dependencies=[SCHOOL_RECORDS])
async def end_support(org_id: int, user_id: int, current_user: PublicUser = USER, db_session: Session = DB):
    return support.staff_end(db_session, current_user, org_id, user_id)


@router.get("/orgs/{org_id}/students/{user_id}/record", dependencies=[SCHOOL_RECORDS])
async def open_learner(org_id: int, user_id: int, current_user: PublicUser = USER, db_session: Session = DB):
    """A supported learner's school record and what their portfolio shares. Needs an active link."""
    return support.open_learner(db_session, current_user, org_id, user_id)


@router.get("/support")
async def my_supports(current_user: PublicUser = USER, db_session: Session = DB):
    """The schools supporting you, or asking to."""
    return support.mine(db_session, current_user)


@router.post("/support/{support_uuid}/answer")
async def answer_support(support_uuid: str, payload: SupportAnswer, current_user: PublicUser = USER, db_session: Session = DB):
    return support.answer(db_session, current_user, support_uuid, payload.accept, payload.request_uuid)


@router.post("/support/{support_uuid}/end")
async def stop_support(support_uuid: str, current_user: PublicUser = USER, db_session: Session = DB):
    return support.end(db_session, current_user, support_uuid)


@router.get("/orgs/{org_id}/students/{user_id}/chat")
async def student_chat(org_id: int, user_id: int, before: str | None = None, goal_uuid: str | None = None, step_uuid: str | None = None,
                       audience: Literal["all", "learner", "staff"] | None = None, current_user: PublicUser = USER, db_session: Session = DB):
    return views.student_chat(db_session, current_user, org_id, user_id, before, goal_uuid, step_uuid, audience)


@router.get("/orgs/{org_id}/waiting")
async def waiting(org_id: int, mine: bool = True, current_user: PublicUser = USER, db_session: Session = DB):
    return views.waiting(db_session, current_user, org_id, mine)


@router.get("/orgs/{org_id}/reports")
async def list_reports(org_id: int, status: str = "open", current_user: PublicUser = USER, db_session: Session = DB):
    return reports.list_reports(db_session, current_user, org_id, status)


@router.put("/orgs/{org_id}/reports/{report_uuid}")
async def review_report(org_id: int, report_uuid: str, payload: ChatReportReview, current_user: PublicUser = USER, db_session: Session = DB):
    return reports.review(db_session, current_user, org_id, report_uuid, payload.status)


@router.get("/orgs/{org_id}/people")
async def people_directory(org_id: int, q: str = "", offset: int = 0, limit: int = directory.PAGE, status: Literal["active", "alumni", "all"] = "active",
                           current_user: PublicUser = USER, db_session: Session = DB):
    return directory.directory(db_session, current_user, org_id, q, offset, limit, status)


@router.get("/orgs/{org_id}/people/feed")
async def people_feed(org_id: int, q: str = "", offset: int = 0, limit: int = feed.PAGE, status: Literal["active", "alumni", "all"] = "active",
                      kind: Literal["all", "learners", "staff", "groups"] = "all", current_user: PublicUser = USER, db_session: Session = DB):
    return feed.people_feed(db_session, current_user, org_id, q, offset, limit, status, kind)


@router.get("/orgs/{org_id}/threads/people/{user_id}")
async def person_thread(org_id: int, user_id: int, goal_uuid: str | None = None, current_user: PublicUser = USER, db_session: Session = DB):
    return threads.person_thread(db_session, current_user, org_id, user_id, goal_uuid)


@router.post("/orgs/{org_id}/threads/people/{user_id}/opened")
async def person_thread_opened(org_id: int, user_id: int, goal_uuid: str, current_user: PublicUser = USER, db_session: Session = DB):
    """Staff opened this learner's plan thread: it moves to the top of their Recent threads (CN-82)."""
    return staff_home.opened(db_session, current_user, org_id, user_id, goal_uuid)


@router.get("/orgs/{org_id}/threads/groups/{group_id}")
async def group_thread(org_id: int, group_id: int, assignment_uuid: str | None = None, current_user: PublicUser = USER, db_session: Session = DB):
    return threads.group_thread(db_session, current_user, org_id, group_id, assignment_uuid)


@router.get("/orgs/{org_id}/threads/home")
async def staff_connect_home(org_id: int, current_user: PublicUser = USER, db_session: Session = DB):
    """A staff member's Connect home: staff threads, their assignments, their recent threads (CN-80)."""
    return staff_home.home(db_session, current_user, org_id)


@router.get("/orgs/{org_id}/threads/staff")
async def staff_room_thread(org_id: int, current_user: PublicUser = USER, db_session: Session = DB):
    return threads.staff_room_thread(db_session, current_user, org_id)


@router.get("/orgs/{org_id}/threads/org")
async def org_thread(org_id: int, current_user: PublicUser = USER, db_session: Session = DB):
    return threads.org_thread(db_session, current_user, org_id)


@router.get("/orgs/{org_id}/people/{username}/activity")
async def person_activity(org_id: int, username: str, current_user: PublicUser = USER, db_session: Session = DB):
    return feed.person_activity(db_session, current_user, org_id, username)


@router.get("/orgs/{org_id}/groups/{group_id}")
async def group_detail(org_id: int, group_id: int, current_user: PublicUser = USER, db_session: Session = DB):
    return feed.group_detail(db_session, current_user, org_id, group_id)


@router.get("/orgs/{org_id}/learners/{user_id}/records/export")
async def export_learner_records(org_id: int, user_id: int, current_user: PublicUser = USER, db_session: Session = DB):
    """A zip with the learner's records in a file a parent can read, the EPP PDFs and their hand-ins (admins)."""
    name, body = records_requests.export(db_session, current_user, org_id, user_id)

    def chunks():
        try:
            while chunk := body.read(1024 * 1024):
                yield chunk
        finally:
            body.close()

    return StreamingResponse(chunks(), media_type="application/zip", headers={
        "Content-Disposition": f'attachment; filename="{name}"', "Cache-Control": "no-store",
    })


@router.get("/orgs/{org_id}/learners/{user_id}/records/access")
async def learner_records_access(org_id: int, user_id: int, offset: int = 0, current_user: PublicUser = USER, db_session: Session = DB):
    """Which staff opened the learner's records, and when (admins, any tier)."""
    return records_requests.access(db_session, current_user, org_id, user_id, offset)


@router.get("/orgs/{org_id}/learners/{user_id}/records/delete")
async def learner_delete_preview(org_id: int, user_id: int, current_user: PublicUser = USER, db_session: Session = DB):
    """What deleting the learner removes and what the organization keeps, and why."""
    return records_requests.delete_preview(db_session, current_user, org_id, user_id)


class LearnerDelete(BaseModel):
    confirm: str = Field(max_length=200)


@router.post("/orgs/{org_id}/learners/{user_id}/records/delete")
async def delete_learner(org_id: int, user_id: int, payload: LearnerDelete, current_user: PublicUser = USER, db_session: Session = DB):
    """Delete the learner and their data (an account that belongs only to this organization)."""
    return records_requests.delete(db_session, current_user, org_id, user_id, payload.confirm)


@router.get("/orgs/{org_id}/people/{username}")
async def person_profile(org_id: int, username: str, current_user: PublicUser = USER, db_session: Session = DB):
    return profile.profile(db_session, current_user, org_id, username)


@router.get("/orgs/{org_id}/chats")
async def people_chats(org_id: int, current_user: PublicUser = USER, db_session: Session = DB):
    return directory.chat_list(db_session, current_user, org_id)


@router.post("/orgs/{org_id}/groups/{group_id}/chat")
async def open_group_chat(org_id: int, group_id: int, current_user: PublicUser = USER, db_session: Session = DB):
    return group_chats.open_group_chat(db_session, current_user, org_id, group_id)


@router.get("/orgs/{org_id}/school-records")
async def get_school_records(org_id: int, current_user: PublicUser = USER, db_session: Session = DB):
    """Whether the organization uses school records and the Education Plan and Profile."""
    return school_records.get_setting(db_session, current_user, org_id)


@router.put("/orgs/{org_id}/school-records")
async def update_school_records(org_id: int, payload: school_records.SchoolRecordsSetting, current_user: PublicUser = USER, db_session: Session = DB):
    return school_records.update_setting(db_session, current_user, org_id, payload)


@router.get("/orgs/{org_id}/messaging")
async def get_messaging_policy(org_id: int, current_user: PublicUser = USER, db_session: Session = DB):
    return messaging.get_policy(db_session, current_user, org_id)


@router.put("/orgs/{org_id}/messaging")
async def update_messaging_policy(org_id: int, payload: MessagingPolicy, current_user: PublicUser = USER, db_session: Session = DB):
    return messaging.update_policy(db_session, current_user, org_id, payload)
