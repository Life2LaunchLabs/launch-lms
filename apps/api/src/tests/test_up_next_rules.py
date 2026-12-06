"""PN-02 Up next on the goal list: what the plan switcher and the goal rows say comes next (DEV-293)."""

from src.db.goals import StepStatus, StepSubmission
from src.services.goals import goals
from src.tests.test_goals import ADMIN, LEARNER, _issue, _published, _session, _status, _step, _user


def test_pn02_a_step_sent_back_is_up_next_on_the_goal_list_ahead_of_earlier_open_steps():
    with _session() as db:
        template = _published(db, {"type": "task", "title": "Upload your resume"}, {"type": "write", "title": "Describe your dream job", "review_required": True})
        goal = _issue(db, template)
        row = lambda: next(item for item in goals.list_my_goals(db, _user(LEARNER)) if item["goal_uuid"] == goal.goal_uuid)  # noqa: E731
        assert row()["next_step"] == "Upload your resume"
        dream = _step(goals.get_goal(db, _user(LEARNER), goal.goal_uuid), "Describe your dream job")
        goals.save_submission(db, _user(LEARNER), goal.goal_uuid, dream["step_uuid"], StepSubmission(submission={"text": "Nurse"}))
        _status(db, LEARNER, goal, dream, StepStatus.SUBMITTED)
        assert row()["next_step"] == "Upload your resume"
        # Staff send it back: it comes before the open step above it, as on the goal page and the phase page.
        _status(db, ADMIN, goal, dream, StepStatus.CHANGES_REQUESTED, "Say why")
        assert row()["next_step"] == "Describe your dream job"
        # Handed in again, the first open step is next once more.
        _status(db, LEARNER, goal, dream, StepStatus.SUBMITTED)
        assert row()["next_step"] == "Upload your resume"
