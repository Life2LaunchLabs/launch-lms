"""TH-10 Help one learner from the group (v0.12.0): each learner's plan thread has a Staff notes room that only
staff with access to the plan read and write, and a plan assigned to one learner has a plan thread like any
other. Named after the Connect rules they prove (CN-111 to CN-113)."""

import pytest
from fastapi import HTTPException
from sqlmodel import select

from src.db.goal_templates import GoalAssignmentRequest
from src.db.goals import Goal, GoalAssignment
from src.db.notifications import NotificationEvent
from src.db.user_organizations import UserOrganization
from src.db.users import User
from src.services.connect import chats, plan_thread, rooms, workspace
from src.services.goals import assignments, goals
from src.services.school import staff_home
from src.tests.test_goal_assignments_admin import COACH, ESSAY, VISIT, _assign, _goal
from src.tests.test_goals import ADMIN, LEARNER, NOW, _published, _user
from src.tests.test_plan_thread import PARENT, _session, _team

OTHER_STAFF = 8


def _with_other_staff(db) -> None:
    """A staff member of the organization who isn't on this plan."""
    db.add(User(id=OTHER_STAFF, user_uuid="user_8", username="ola", email="ola@example.com", first_name="Ola", last_name="Other", creation_date=NOW, update_date=NOW))
    db.add(UserOrganization(user_id=OTHER_STAFF, org_id=1, role_id=2, creation_date=NOW, update_date=NOW))
    db.commit()


def _plan(db) -> Goal:
    return _goal(db, LEARNER, _assign(db, VISIT, ESSAY, staff=(COACH,))["assignment_uuid"])


def _denied(call, *args, **kwargs) -> int:
    with pytest.raises(HTTPException) as error:
        call(*args, **kwargs)
    return error.value.status_code


def _staff_notes(db, user_id: int, goal: Goal) -> list[str]:
    return [item["body"] for item in plan_thread.room(db, _user(user_id), goal.goal_uuid, rooms.STAFF)["messages"]]


def test_cn111_each_learners_plan_thread_has_a_staff_notes_room_staff_on_the_plan_read_and_write():
    with _session() as db:
        goal = _plan(db)
        uuid = workspace.chat_for_goal(db, goal).conversation_uuid
        assert rooms.STAFF in [item["key"] for item in plan_thread.thread(db, _user(COACH), goal.goal_uuid)["rooms"]]
        chats.send(db, _user(COACH), uuid, "Lee is behind on the essay", room=rooms.STAFF)
        chats.send(db, _user(ADMIN), uuid, "I'll call home", room=rooms.STAFF)
        for staff in (COACH, ADMIN):
            assert _staff_notes(db, staff, goal) == ["Lee is behind on the essay", "I'll call home"]
        # One room per learner per plan: the other learner's plan thread doesn't have these notes.
        other = workspace.chat_for_goal(db, _goal(db, 3, db.get(GoalAssignment, goal.assignment_id).assignment_uuid))
        assert other.conversation_uuid != uuid
        assert all(item["body"] != "Lee is behind on the essay" for item in chats.get_chat(db, _user(COACH), other.conversation_uuid)["messages"])


def test_cn111_staff_without_access_to_the_plan_cannot_read_or_write_its_staff_notes():
    with _session() as db:
        _with_other_staff(db)
        goal = _plan(db)
        uuid = workspace.chat_for_goal(db, goal).conversation_uuid
        chats.send(db, _user(COACH), uuid, "Private to Lee's staff", room=rooms.STAFF)
        assert _denied(plan_thread.room, db, _user(OTHER_STAFF), goal.goal_uuid, rooms.STAFF) in (403, 404)
        assert _denied(chats.send, db, _user(OTHER_STAFF), uuid, "Can I see?", room=rooms.STAFF) in (403, 404)
        with pytest.raises(HTTPException):
            chats.get_chat(db, _user(OTHER_STAFF), uuid)


def test_cn112_staff_notes_never_reach_the_learner_or_their_team_in_previews_counts_or_emails():
    with _session() as db:
        goal = _plan(db)
        _team(db, PARENT)
        plan_thread.set_team_access(db, _user(LEARNER), goal.goal_uuid, "user_7", "comment")
        uuid = workspace.chat_for_goal(db, goal).conversation_uuid
        chats.send(db, _user(COACH), uuid, "Hello Lee", room=rooms.MAIN)
        before = {person: chats.counts(db, _user(person))["unread"] for person in (LEARNER, PARENT)}
        chats.send(db, _user(COACH), uuid, "Lee's attendance is slipping", room=rooms.STAFF)
        for person in (LEARNER, PARENT):
            assert chats.counts(db, _user(person))["unread"] == before[person]
            listed = [chat for chat in chats.list_chats(db, _user(person))["chats"] if chat["conversation_uuid"] == uuid]
            assert all((chat.get("last_message") or {}).get("body") != "Lee's attendance is slipping" for chat in listed)
        # No email waits for them about it: only the Main thread message is queued for the learner.
        queued = db.exec(select(NotificationEvent).where(NotificationEvent.kind == "message_unread")).all()
        assert all(event.recipient_user_id != PARENT for event in queued)
        assert len([event for event in queued if event.recipient_user_id == LEARNER]) <= 1


def test_cn113_a_plan_assigned_to_one_learner_has_a_plan_thread_listed_under_assignments():
    with _session() as db:
        template = _published(db, VISIT)
        single = assignments.assign(db, _user(ADMIN), 1, template.template_uuid, GoalAssignmentRequest(user_id=LEARNER, staff_user_ids=[COACH]))
        goal = db.exec(select(Goal).join(GoalAssignment, GoalAssignment.id == Goal.assignment_id).where(GoalAssignment.assignment_uuid == single["assignment_uuid"])).one()
        goals.respond(db, _user(LEARNER), goal.goal_uuid, True)
        thread = plan_thread.thread(db, _user(COACH), goal.goal_uuid)
        assert [item["key"] for item in thread["rooms"]][:1] == [rooms.MAIN] and rooms.STAFF in [item["key"] for item in thread["rooms"]]
        card = next(item for item in staff_home.home(db, _user(COACH), 1)["assignments"] if item["assignment_uuid"] == single["assignment_uuid"])
        assert card["thread"] == {"kind": "person", "user_id": LEARNER, "plan": goal.goal_uuid}

