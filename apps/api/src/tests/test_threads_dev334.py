"""DEV-334 (v0.13.0, from feedback): the Nudge button sends for every step a learner's thread shows as past due.
Named after what it proves."""

from datetime import date, timedelta

from src.db.goal_templates import StepRemind
from src.db.goals import GoalStage
from src.services.goals import assignment_messages, assignment_steps
from src.tests.test_goal_assignments_admin import COACH, ESSAY, _assign, _goal, _goal_step, _session
from src.tests.test_goals import ADMIN, LEARNER, NOW, _user


def _behind_in_a_later_stage(db):
    """A learner past due on a step in a stage they haven't reached: it has no due date of its own, but the plan's end has passed."""
    uuid = _assign(db, ESSAY, staff=(ADMIN, COACH))["assignment_uuid"]
    goal = _goal(db, LEARNER, uuid)
    later = GoalStage(stage_uuid="stage_later", goal_id=int(goal.id), position=99, title="Later", creation_date=NOW, update_date=NOW)
    db.add(later)
    db.flush()
    step = _goal_step(db, goal, "essay")
    step.stage_id, step.due_date = int(later.id), None
    goal.target_date = date.today() - timedelta(days=3)
    db.add_all([step, goal])
    db.commit()
    return uuid, goal, step


def test_dev334_a_step_the_learners_thread_shows_past_due_can_be_nudged():
    with _session() as db:
        uuid, goal, step = _behind_in_a_later_stage(db)
        assignment = assignment_messages._assignment(db, _user(COACH), 1, uuid)
        assert [line["step_key"] for line in assignment_messages._past_due(db, assignment, goal, COACH)] == ["essay"]
        sent = assignment_steps.remind(db, _user(COACH), 1, uuid, "essay", StepRemind(user_uuids=["user_2"]))
        assert [item["user"]["id"] for item in sent["reminded"]] == [LEARNER] and sent["skipped"] == []

