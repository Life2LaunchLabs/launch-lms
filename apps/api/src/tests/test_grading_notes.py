"""TH-9 Grade a step's hand-ins and route my notes (v0.12.0). Named after the Connect rules they prove (CN-103)."""

import pytest
from fastapi import HTTPException

from src.db.goals import Goal, StepStatus, StepSubmission
from src.services.connect import plan_thread, rooms
from src.services.goals import completion, goals, review
from src.tests.test_goal_assignments_admin import COACH, ESSAY, _assign, _goal, _goal_step
from src.tests.test_goals import ADMIN, LEARNER, OTHER, _status, _user
from src.tests.test_plan_thread import PARENT, _session, _team
from src.tests.test_staff_notes import OTHER_STAFF, _with_other_staff


def _handed_in(db) -> tuple[Goal, str]:
    goal = _goal(db, LEARNER, _assign(db, ESSAY, staff=(COACH,))["assignment_uuid"])
    step = _goal_step(db, goal, "essay")
    goals.save_submission(db, _user(LEARNER), goal.goal_uuid, step.step_uuid, StepSubmission(submission={"text": "Draft"}))
    _status(db, LEARNER, goal, {"step_uuid": step.step_uuid}, StepStatus.COMPLETED)  # Turns it in: the step needs review.
    return goal, step.step_uuid


def _room(db, user_id: int, goal: Goal, room: str, step_uuid: str) -> list[dict]:
    return plan_thread.room(db, _user(user_id), goal.goal_uuid, room, step_uuid)["messages"]


def _denied(call, *args) -> int:
    with pytest.raises(HTTPException) as error:
        call(*args)
    return error.value.status_code


def test_cn103_the_note_to_the_learner_posts_to_the_main_thread_of_their_plan_thread_on_the_step():
    with _session() as db:
        goal, step_uuid = _handed_in(db)
        review.decide(db, _user(COACH), 1, step_uuid, "flag", "Add a thesis to the first paragraph")
        for reader in (LEARNER, COACH):
            notes = [event.get("note") for item in _room(db, reader, goal, rooms.MAIN, step_uuid) for event in (item.get("card") or {}).get("events") or []]
            assert "Add a thesis to the first paragraph" in notes
        # Never in Staff notes.
        assert all("thesis" not in (item.get("body") or "") for item in _room(db, COACH, goal, rooms.STAFF, step_uuid))


def test_cn103_a_staff_note_from_grading_goes_to_that_learners_staff_notes_room_on_the_step():
    with _session() as db:
        goal, step_uuid = _handed_in(db)
        result = review.add_staff_note(db, _user(COACH), 1, step_uuid, "Strong ideas, weak structure")
        assert [note["message"] for note in result["staff_notes"]] == ["Strong ideas, weak structure"]
        for reader in (COACH, ADMIN):
            assert [item["body"] for item in _room(db, reader, goal, rooms.STAFF, step_uuid)] == ["Strong ideas, weak structure"]
        assert all(item.get("body") != "Strong ideas, weak structure" for item in _room(db, LEARNER, goal, rooms.MAIN, step_uuid))
        # The grading screen shows it with the hand-in, and the other learner's step has none.
        item = next(entry for entry in review.review_queue(db, _user(COACH), 1, _assignment_uuid(db, goal), "essay")["items"] if entry["step_uuid"] == step_uuid)
        assert [note["message"] for note in item["staff_notes"]] == ["Strong ideas, weak structure"]
        other = _goal_step(db, _goal(db, OTHER, _assignment_uuid(db, goal)), "essay")
        assert review.staff_notes(db, _goal(db, OTHER, _assignment_uuid(db, goal)), other, completion.progress_view(db, other)) == []


def test_cn103_the_learner_their_team_and_staff_off_the_plan_never_read_or_write_grading_staff_notes():
    with _session() as db:
        _with_other_staff(db)
        goal, step_uuid = _handed_in(db)
        _team(db, PARENT)
        plan_thread.set_team_access(db, _user(LEARNER), goal.goal_uuid, "user_7", "comment")
        review.add_staff_note(db, _user(COACH), 1, step_uuid, "Call home about the essay")
        for person in (LEARNER, PARENT, OTHER_STAFF):
            assert _denied(plan_thread.room, db, _user(person), goal.goal_uuid, rooms.STAFF, step_uuid) in (403, 404)
            assert _denied(review.add_staff_note, db, _user(person), 1, step_uuid, "Let me in") in (403, 404)
        for person in (LEARNER, PARENT):
            for room in (rooms.MAIN, rooms.TEAM):
                try:
                    messages = _room(db, person, goal, room, step_uuid)
                except HTTPException:
                    continue
                assert all("Call home" not in (item.get("body") or "") for item in messages)


def _assignment_uuid(db, goal: Goal) -> str:
    from src.db.goals import GoalAssignment

    return db.get(GoalAssignment, goal.assignment_id).assignment_uuid


def test_cn100_a_group_step_counts_the_hand_ins_waiting_on_the_reviewer_so_grading_opens_from_it():
    from src.db.goals import GoalAssignment
    from src.services.school import threads

    with _session() as db:
        goal, _ = _handed_in(db)
        run = db.get(GoalAssignment, goal.assignment_id)
        view = threads.group_thread(db, _user(COACH), 1, int(run.usergroup_id), run.assignment_uuid)
        assert view["to_review"] == {"essay": 1} and view["counts"]["review"] == 1
