"""DEV-337 (v0.13.0, from feedback): a team member's counts match what they can see. Named after what each fix proves."""

from src.services.connect import chats, plan_thread, rooms, workspace
from src.tests.test_goal_assignments_admin import COACH
from src.tests.test_goals import LEARNER, _user
from src.tests.test_plan_thread import PARENT, _plan, _team
from src.tests.test_plan_thread import _session as _plan_session


def test_dev337_a_team_members_chat_count_holds_only_messages_in_rooms_they_read():
    with _plan_session() as db:
        goal = _plan(db)
        _team(db, PARENT)
        plan_thread.set_team_access(db, _user(LEARNER), goal.goal_uuid, "user_7", "comment")
        uuid = workspace.chat_for_goal(db, goal).conversation_uuid
        about = {"goal_uuid": goal.goal_uuid}
        chats.send(db, _user(LEARNER), uuid, "Question for my counselor", about, room=rooms.MAIN)
        chats.send(db, _user(COACH), uuid, "Here's the answer", about, room=rooms.MAIN)
        chats.send(db, _user(LEARNER), uuid, "Mom, look at this", about, room=rooms.TEAM)
        chats.send(db, _user(PARENT), uuid, "Looks great", about, room=rooms.TEAM)
        # The parent reads two messages, so the Chat button says two: the Main thread's never show up as a count.
        assert workspace.goal_chat(db, _user(PARENT), goal.goal_uuid)["count"] == 2
        # Staff never count My team either; the learner reads every room (the Main thread also holds the plan's "Started" card).
        coach = workspace.goal_chat(db, _user(COACH), goal.goal_uuid)["count"]
        assert workspace.goal_chat(db, _user(LEARNER), goal.goal_uuid)["count"] == coach + 2
