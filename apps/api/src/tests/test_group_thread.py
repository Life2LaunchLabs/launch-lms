"""TH-4 Run a group's assignment from its thread (v0.12.0), the group thread section: who's in it, how learners
reply, answering once for everyone, staff posts reaching each learner's plan thread, and the Staff only room.
Named after the Connect rules they prove."""

import pytest
from fastapi import HTTPException
from sqlmodel import select

from src.db.conversations import ConversationMessage
from src.services.connect import chats, group_thread, plan_thread, rooms, workspace
from src.services.school import threads
from src.tests.test_cohort_chat import PRINCIPAL, _chat, _helper, _members, _session
from src.tests.test_goal_assignments_admin import COACH, ESSAY, VISIT, _assign, _goal, _goal_step
from src.tests.test_goals import ADMIN, LEARNER, OTHER, _user


def _denied(call, *args, **kwargs) -> int:
    with pytest.raises(HTTPException) as error:
        call(*args, **kwargs)
    return error.value.status_code


def _group(db) -> tuple[str, str]:
    uuid = _assign(db, VISIT, ESSAY, staff=(COACH,))["assignment_uuid"]
    return uuid, _chat(db, COACH, uuid, "group")["conversation_uuid"]


def _bodies(db, user_id: int, chat_uuid: str) -> list[str]:
    return [item["body"] for item in chats.get_chat(db, _user(user_id), chat_uuid)["messages"]]


def test_cn90_a_group_assignment_has_one_group_thread_with_its_learners_staff_and_admins():
    with _session() as db:
        uuid, chat_uuid = _group(db)
        helper = _helper(db, uuid)
        assert _members(db, chat_uuid) == {LEARNER, OTHER, COACH, ADMIN, PRINCIPAL}
        assert _chat(db, LEARNER, uuid, "group")["conversation_uuid"] == chat_uuid
        # A learner's own helper isn't in it.
        assert _denied(_chat, db, helper, uuid, "group") == 403


def test_cn92_by_default_a_learners_reply_goes_to_staff_only_and_other_learners_never_see_it():
    with _session() as db:
        uuid, chat_uuid = _group(db)
        assert group_thread.settings(db, _user(COACH), 1, uuid)["replies"] == "staff"
        chats.send(db, _user(LEARNER), chat_uuid, "I can't make the campus visit")
        # Staff and the learner who wrote it read it; the other learner, trying to read the thread, gets nothing of it.
        assert "I can't make the campus visit" in _bodies(db, COACH, chat_uuid)
        assert "I can't make the campus visit" in _bodies(db, LEARNER, chat_uuid)
        assert "I can't make the campus visit" not in _bodies(db, OTHER, chat_uuid)
        assert chats.get_chat(db, _user(OTHER), chat_uuid)["unread"] == 0


def test_cn92_everyone_sees_replies_or_only_staff_post_as_the_group_chooses():
    with _session() as db:
        uuid, chat_uuid = _group(db)
        group_thread.set_replies(db, _user(COACH), 1, uuid, "everyone")
        chats.send(db, _user(LEARNER), chat_uuid, "Anyone want to carpool?")
        assert "Anyone want to carpool?" in _bodies(db, OTHER, chat_uuid)
        group_thread.set_replies(db, _user(COACH), 1, uuid, "staff_post")
        assert _denied(chats.send, db, _user(OTHER), chat_uuid, "Me!") == 403
        chats.send(db, _user(COACH), chat_uuid, "Vans leave at 9")
        assert "Vans leave at 9" in _bodies(db, OTHER, chat_uuid)


def test_cn92_only_the_assignments_staff_change_how_the_group_replies():
    with _session() as db:
        uuid, _ = _group(db)
        assert _denied(group_thread.set_replies, db, _user(LEARNER), 1, uuid, "everyone") == 403
        assert _denied(group_thread.settings, db, _user(OTHER), 1, uuid) == 403
        assert _denied(group_thread.set_replies, db, _user(COACH), 1, uuid, "anything") == 422
        assert group_thread.settings(db, _user(PRINCIPAL), 1, uuid)["replies"] == "staff"


def test_cn93_staff_answer_once_for_everyone_who_asked_about_a_step():
    with _session() as db:
        uuid, chat_uuid = _group(db)
        for learner in (LEARNER, OTHER):
            goal = _goal(db, learner, uuid)
            step = _goal_step(db, goal, "visit")
            thread = workspace.chat_for_goal(db, goal)
            chats.send(db, _user(learner), thread.conversation_uuid, "Do we need permission slips?", {"goal_uuid": goal.goal_uuid, "step_uuid": step.step_uuid}, room=rooms.MAIN)
        asked = threads._asked(db, _assignment(db, uuid))
        assert [(item["step_key"], sorted(person["id"] for person in item["learners"])) for item in asked] == [("visit", sorted([LEARNER, OTHER]))]
        # One answer to the whole group, on the step, answers both of them in their own threads.
        chats.send(db, _user(COACH), chat_uuid, "Yes, bring them signed by Friday", {"goal_uuid": uuid, "step_uuid": "visit"})
        assert threads._asked(db, _assignment(db, uuid)) == []
        assert len([row for row in db.exec(select(ConversationMessage).where(ConversationMessage.body == "Yes, bring them signed by Friday")).all()]) == 3


def test_cn97_a_staff_post_in_the_group_thread_shows_in_each_learners_plan_thread_marked_as_sent_to_the_group():
    with _session() as db:
        uuid, chat_uuid = _group(db)
        chats.send(db, _user(COACH), chat_uuid, "Visits are next week", {"goal_uuid": uuid, "step_uuid": "visit"})
        for learner in (LEARNER, OTHER):
            goal = _goal(db, learner, uuid)
            step_uuid = _goal_step(db, goal, "visit").step_uuid
            room = plan_thread.room(db, _user(learner), goal.goal_uuid, rooms.MAIN, step_uuid)
            copy = next(item for item in room["messages"] if item["body"] == "Visits are next week")
            assert copy["card"]["type"] == "group_post" and copy["card"]["assignment_uuid"] == uuid
        # Staff-only notes and learners' replies are never copied.
        chats.send(db, _user(COACH), chat_uuid, "Lee needs a ride", staff_only=True)
        chats.send(db, _user(LEARNER), chat_uuid, "Thanks!")
        copies = db.exec(select(ConversationMessage).where(ConversationMessage.body.in_(["Lee needs a ride", "Thanks!"]))).all()  # type: ignore[attr-defined]
        assert len(copies) == 2


def test_cn98_the_group_threads_staff_only_room_is_never_seen_by_learners():
    with _session() as db:
        uuid, chat_uuid = _group(db)
        chats.send(db, _user(COACH), chat_uuid, "Sam is struggling with the essay", staff_only=True)
        assert "Sam is struggling with the essay" in _bodies(db, PRINCIPAL, chat_uuid)
        for learner in (LEARNER, OTHER):
            assert "Sam is struggling with the essay" not in _bodies(db, learner, chat_uuid)
            assert [m["body"] for m in chats.get_chat(db, _user(learner), chat_uuid, audience="staff")["messages"]] == []
            assert _denied(chats.send, db, _user(learner), chat_uuid, "Psst", staff_only=True) == 403


def _assignment(db, uuid: str):
    from src.db.goals import GoalAssignment

    return db.exec(select(GoalAssignment).where(GoalAssignment.assignment_uuid == uuid)).one()


def test_cn91_each_step_of_the_group_thread_carries_its_latest_line_and_staff_only_lines_reach_only_staff():
    from src.services.connect import cohort

    with _session() as db:
        uuid, chat_uuid = _group(db)
        chats.send(db, _user(COACH), chat_uuid, "Visits are next week", {"goal_uuid": uuid, "step_uuid": "visit"})
        chats.send(db, _user(COACH), chat_uuid, "Watch Lee on the essay", {"goal_uuid": uuid, "step_uuid": "essay"}, staff_only=True)
        latest = cohort.cohort_chat(db, _user(COACH), 1, uuid, "group")["latest"]
        assert latest["visit"]["text"] == "Visits are next week" and latest["visit"]["who"] == "You"
        assert latest["essay"]["text"] == "Watch Lee on the essay"
        # A learner reading the group chat never gets the staff-only line as a step's latest.
        mine = cohort.cohort_chat(db, _user(LEARNER), 1, uuid, "group")["latest"]
        assert "essay" not in mine and mine["visit"]["text"] == "Visits are next week"


def test_cn94_thread_info_counts_helpers_waiting_to_join_the_assignments_main_threads():
    with _session() as db:
        uuid, _ = _group(db)
        assignment = _assignment(db, uuid)
        assert threads.group_thread(db, _user(ADMIN), 1, int(assignment.usergroup_id), uuid)["counts"]["requests"] == 0
        helper = _helper(db, uuid)
        goal = _goal(db, LEARNER, uuid)
        from src.db.users import User

        request = plan_thread.ask_for_main(db, _user(LEARNER), goal.goal_uuid, db.get(User, helper).user_uuid)["request_uuid"]
        # Not until the helper says yes: then it waits on staff.
        assert threads.group_thread(db, _user(ADMIN), 1, int(assignment.usergroup_id), uuid)["counts"]["requests"] == 0
        plan_thread.answer_main(db, _user(helper), goal.goal_uuid, request, True)
        info = threads.group_thread(db, _user(ADMIN), 1, int(assignment.usergroup_id), uuid)
        assert info["counts"]["requests"] == 1
        # The whole group's view, with no assignment open, doesn't count them.
        assert threads.group_thread(db, _user(ADMIN), 1, int(assignment.usergroup_id))["counts"]["requests"] == 0


def _together(db, uuid: str, user_id: int) -> None:
    """A learner finishes the visit and turns in the essay."""
    from src.db.goals import StepStatus, StepSubmission
    from src.services.goals import goals
    from src.tests.test_goals import _status

    goal = _goal(db, user_id, uuid)
    essay = _goal_step(db, goal, "essay").step_uuid
    goals.save_submission(db, _user(user_id), goal.goal_uuid, essay, StepSubmission(submission={"text": "Draft"}))
    _status(db, user_id, goal, {"step_uuid": _goal_step(db, goal, "visit").step_uuid}, StepStatus.COMPLETED)
    _status(db, user_id, goal, {"step_uuid": essay}, StepStatus.COMPLETED)


def test_cn95_a_group_steps_updates_are_dated_lines_with_a_count_and_the_names_behind_it():
    from src.services.goals import review

    with _session() as db:
        uuid, _ = _group(db)
        group = int(_assignment(db, uuid).usergroup_id)
        for learner in (LEARNER, OTHER):
            _together(db, uuid, learner)
        lines = threads.group_thread(db, _user(ADMIN), 1, group, uuid)["step_activity"]
        # Both learners' hand-ins are one line on the essay, both visits one line on the visit.
        assert [(line["event"], line["count"]) for line in lines["essay"]] == [("turned_in", 2)]
        assert [(line["event"], line["count"]) for line in lines["visit"]] == [("finished", 2)]
        assert {person["id"] for person in lines["essay"][0]["learners"]} == {LEARNER, OTHER}
        assert lines["essay"][0]["by"] is None and lines["essay"][0]["first_at"] <= lines["essay"][0]["last_at"]
        # Staff approving one is a line of its own, naming who approved it and for whom.
        essay = _goal_step(db, _goal(db, LEARNER, uuid), "essay").step_uuid
        review.decide(db, _user(ADMIN), 1, essay, "confirm", "")
        lines = threads.group_thread(db, _user(ADMIN), 1, group, uuid)["step_activity"]["essay"]
        assert [(line["event"], line["count"]) for line in lines] == [("turned_in", 2), ("approved", 1)]
        assert lines[1]["by"]["id"] == ADMIN and [person["id"] for person in lines[1]["learners"]] == [LEARNER]
        # With no assignment open there are no step lines.
        assert threads.group_thread(db, _user(ADMIN), 1, group)["step_activity"] == {}


def test_cn95_a_learner_never_reads_the_groups_step_lines():
    with _session() as db:
        uuid, _ = _group(db)
        group = int(_assignment(db, uuid).usergroup_id)
        _together(db, uuid, OTHER)
        # The group thread with its names behind each count is staff's: a learner of the group gets nothing.
        assert _denied(threads.group_thread, db, _user(LEARNER), 1, group, uuid) in (403, 404)
