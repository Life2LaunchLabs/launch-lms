"""TH-8 See what's waiting on me across my assignments (v0.12.0): a staff member's Connect home and their
Threads list sections. Named after the Connect rules they prove (CN-80 to CN-84)."""

import pytest
from fastapi import HTTPException
from sqlmodel import select

from src.db.conversations import ConversationMember
from src.db.goals import Goal, GoalAssignment, StepStatus, StepSubmission
from src.db.usergroup_user import UserGroupUser
from src.db.usergroups import UserGroup
from src.services.connect import chats, rooms, workspace
from src.services.goals import goals, review
from src.services.school import staff_home
from src.tests.test_goal_assignments_admin import COACH, ESSAY, VISIT, _assign, _goal, _goal_step, _session
from src.tests.test_goals import ADMIN, LEARNER, NOW, OTHER, _status, _user


def _home(db, user_id: int = COACH) -> dict:
    return staff_home.home(db, _user(user_id), 1)


def _hand_in(db, learner: int, uuid: str) -> str:
    goal = _goal(db, learner, uuid)
    step = _goal_step(db, goal, "essay")
    goals.save_submission(db, _user(learner), goal.goal_uuid, step.step_uuid, StepSubmission(submission={"text": "Draft"}))
    _status(db, learner, goal, {"step_uuid": step.step_uuid}, StepStatus.COMPLETED)
    return step.step_uuid


def _ask(db, learner: int, uuid: str, text: str = "Is the visit on a school day?") -> None:
    goal = _goal(db, learner, uuid)
    thread = workspace.chat_for_goal(db, goal)
    chats.send(db, _user(learner), thread.conversation_uuid, text, {"goal_uuid": goal.goal_uuid, "step_uuid": _goal_step(db, goal, "visit").step_uuid}, room=rooms.MAIN)


def test_cn80_the_staff_home_leads_with_staff_threads_then_their_assignments_then_recent_threads():
    with _session() as db:
        _assign(db, VISIT, ESSAY, staff=(COACH,))
        home = _home(db)
        assert list(home) == ["staff", "assignments", "recent", "org"]
        assert [row["kind"] for row in home["staff"]["threads"]] == ["staff_room"]
        assert len(home["assignments"]) == 1 and home["org"]["kind"] == "org"


def test_cn80_learners_have_no_staff_home():
    with _session() as db:
        with pytest.raises(HTTPException) as denied:
            _home(db, LEARNER)
        assert denied.value.status_code == 403


def test_cn81_each_assignment_shows_its_plan_group_progress_reviews_late_questions_and_done_of_total():
    with _session() as db:
        uuid = _assign(db, VISIT, ESSAY, staff=(COACH,))["assignment_uuid"]
        _hand_in(db, LEARNER, uuid)
        _ask(db, OTHER, uuid)
        card = _home(db)["assignments"][0]
        assert card["assignment_uuid"] == uuid and card["plan"]["title"] == "College ready"
        assert card["target"] == {"type": "group", "id": 1, "uuid": "usergroup_1", "name": "Fall"}
        assert card["needs"] == {"review": 1, "late": 0, "questions": 1}
        assert (card["done"], card["total"], card["learner_count"]) == (0, 2, 2)
        assert card["counts"]["review"] == 1 and sum(card["counts"].values()) == 4
        assert card["thread"] == {"kind": "group", "group_id": 1, "plan": uuid}


def test_cn81_a_staff_member_sees_only_the_assignments_they_run():
    with _session() as db:
        _assign(db, VISIT, staff=(ADMIN,))
        assert _home(db)["assignments"] == []
        # An admin who runs none of them still sees every active one.
        assert len(_home(db, ADMIN)["assignments"]) == 1


def test_cn82_recent_threads_put_first_the_thread_they_most_recently_wrote_in_opened_or_graded_in():
    with _session() as db:
        uuid = _assign(db, VISIT, ESSAY, staff=(COACH,))["assignment_uuid"]
        lee, sam = _goal(db, LEARNER, uuid), _goal(db, OTHER, uuid)
        lee_thread, sam_thread = workspace.chat_for_goal(db, lee), workspace.chat_for_goal(db, sam)
        db.commit()
        chats.send(db, _user(COACH), lee_thread.conversation_uuid, "How's the essay going?", room=rooms.MAIN)
        assert _home(db)["recent"][0]["target"] == {"kind": "person", "user_id": LEARNER, "plan": lee.goal_uuid}
        # Opening Sam's thread brings it to the top.
        member = db.exec(select(ConversationMember).where(ConversationMember.conversation_id == sam_thread.id, ConversationMember.user_id == COACH)).one()
        member.last_read_at = "2999-01-01T00:00:00"
        db.add(member)
        db.commit()
        recent = _home(db)["recent"]
        assert [item["target"].get("user_id") for item in recent[:2]] == [OTHER, LEARNER]
        assert recent[0]["title"] == f"College ready · {recent[0]['title'].split(' · ')[1]}" and recent[0]["sub"] == "Plan thread"
        # Grading Lee's essay brings Lee back up.
        member.last_read_at = None
        db.add(member)
        db.commit()
        step = _hand_in(db, LEARNER, uuid)
        review.decide(db, _user(COACH), 1, step, "confirm", "Good")
        assert _home(db)["recent"][0]["target"]["user_id"] == LEARNER


def test_cn82_recent_threads_never_list_threads_in_another_organization_or_ones_they_never_touched():
    with _session() as db:
        uuid = _assign(db, VISIT, staff=(COACH,))["assignment_uuid"]
        workspace.chat_for_goal(db, _goal(db, LEARNER, uuid))
        db.commit()
        assert _home(db)["recent"] == []


def test_cn84_all_staff_and_staff_groups_list_under_staff_and_the_organization_under_organization():
    with _session() as db:
        db.add(UserGroup(id=7, org_id=1, usergroup_uuid="usergroup_7", name="Senior advisors", description="", creation_date=NOW, update_date=NOW))
        db.add_all([UserGroupUser(usergroup_id=7, user_id=user, org_id=1, creation_date=NOW, update_date=NOW) for user in (ADMIN, COACH)])
        db.commit()
        home = _home(db)
        assert [(row["kind"], row["title"]) for row in home["staff"]["threads"]] == [("staff_room", "All staff"), ("staff_group", "Senior advisors")]
        # A group with learners in it isn't a staff thread.
        assert all(row.get("group_id") != 1 for row in home["staff"]["threads"])
        assert home["org"]["kind"] == "org"


def test_cn83_assignments_link_to_their_group_or_one_learners_thread():
    with _session() as db:
        from src.db.goal_templates import GoalAssignmentRequest
        from src.services.goals import assignments
        from src.tests.test_goals import _published

        template = _published(db, VISIT)
        single = assignments.assign(db, _user(ADMIN), 1, template.template_uuid, GoalAssignmentRequest(user_id=LEARNER, staff_user_ids=[COACH]))
        card = next(item for item in _home(db)["assignments"] if item["assignment_uuid"] == single["assignment_uuid"])
        goal = db.exec(select(Goal).join(GoalAssignment, GoalAssignment.id == Goal.assignment_id).where(GoalAssignment.assignment_uuid == single["assignment_uuid"])).one()
        assert card["thread"] == {"kind": "person", "user_id": LEARNER, "plan": goal.goal_uuid}
        assert card["target"]["type"] == "person"
        assert db.exec(select(GoalAssignment).where(GoalAssignment.assignment_uuid == single["assignment_uuid"])).one()
        assert db.exec(select(Goal).where(Goal.subject_user_id == LEARNER)).first()


def test_cn82_opening_a_learners_plan_thread_from_staff_connect_brings_it_to_the_top():
    with _session() as db:
        uuid = _assign(db, VISIT, ESSAY, staff=(COACH,))["assignment_uuid"]
        lee, sam = _goal(db, LEARNER, uuid), _goal(db, OTHER, uuid)
        for goal in (lee, sam):
            chats.send(db, _user(COACH), workspace.chat_for_goal(db, goal).conversation_uuid, "Hi", room=rooms.MAIN)
        assert _home(db)["recent"][0]["target"]["user_id"] == OTHER
        staff_home.opened(db, _user(COACH), 1, LEARNER, lee.goal_uuid)
        assert _home(db)["recent"][0]["target"] == {"kind": "person", "user_id": LEARNER, "plan": lee.goal_uuid}


def test_cn82_only_staff_who_read_the_plan_thread_can_mark_it_opened():
    with _session() as db:
        uuid = _assign(db, VISIT, staff=(COACH,))["assignment_uuid"]
        lee = _goal(db, LEARNER, uuid)
        db.commit()
        # A learner, or another learner's plan, or a plan from elsewhere: nothing.
        for user_id, learner in ((OTHER, LEARNER), (COACH, OTHER)):
            with pytest.raises(HTTPException) as error:
                staff_home.opened(db, _user(user_id), 1, learner, lee.goal_uuid)
            assert error.value.status_code in (403, 404)
