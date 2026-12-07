"""DEV-336 (v0.13.0, from feedback): "Seen by" names everyone who reads the room, staff on the plan's assignment
included, and a learner's group thread says who reads their reply. Named after what each fix proves."""

from src.db.goal_templates import AssignmentCollaborator, GoalAssignmentRequest
from src.services.connect import chats, group_thread, plan_thread, rooms
from src.services.goals import assignments, goals
from src.tests.test_cohort_chat import _chat
from src.tests.test_goal_assignments_admin import COACH, ESSAY, VISIT, _goal, _session
from src.tests.test_goals import ADMIN, LEARNER, OTHER, _published, _user


def _assigned_with_lead_and_reviewer(db) -> str:
    template = _published(db, VISIT, ESSAY)
    payload = GoalAssignmentRequest(usergroup_id=1, collaborators=[AssignmentCollaborator(user_id=ADMIN, role_key="lead"), AssignmentCollaborator(user_id=COACH, role_key="review")])
    uuid = assignments.assign(db, _user(ADMIN), 1, template.template_uuid, payload)["assignment_uuid"]
    for learner in (LEARNER, OTHER):
        goals.respond(db, _user(learner), _goal(db, learner, uuid).goal_uuid, True)
    return uuid


def test_dev336_a_learners_seen_by_line_names_the_assignments_lead_and_reviewer():
    with _session() as db:
        goal = _goal(db, LEARNER, _assigned_with_lead_and_reviewer(db))
        thread = plan_thread.thread(db, _user(LEARNER), goal.goal_uuid)
        main = next(room for room in thread["rooms"] if room["key"] == rooms.MAIN)
        assert {ADMIN, COACH} <= {person["id"] for person in main["people"]}
        # The reviewer reads Staff notes too, and the learner never gets that room.
        staff_view = plan_thread.thread(db, _user(COACH), goal.goal_uuid)
        assert {room["key"] for room in staff_view["rooms"]} == {rooms.MAIN, rooms.STAFF}
        assert rooms.STAFF not in {room["key"] for room in thread["rooms"]}


def test_dev336_a_learners_group_thread_says_who_reads_their_reply():
    with _session() as db:
        uuid = _assigned_with_lead_and_reviewer(db)
        chat_uuid = _chat(db, COACH, uuid, "group")["conversation_uuid"]
        assert chats.get_chat(db, _user(LEARNER), chat_uuid)["group_replies"] == "staff"
        group_thread.set_replies(db, _user(COACH), 1, uuid, "everyone")
        assert chats.get_chat(db, _user(LEARNER), chat_uuid)["group_replies"] == "everyone"
