"""DEV-328: leaving Add a goal without naming it leaves no goal behind in the goal list or switcher."""

from src.services.goals import goals, launch
from src.tests.test_goal_launch import _submit
from src.tests.test_goals import LEARNER, _session, _user


def _titles(db):
    return [row["title"] for row in goals.list_my_goals(db, _user(LEARNER))]


def test_dev328_an_untouched_draft_stays_off_the_goal_list_and_the_next_add_reuses_it():
    with _session() as db:
        before = _titles(db)
        first = launch.start(db, _user(LEARNER), org_id=1)
        # Backed out without typing: the goal list (switcher and strip) is as it was.
        assert _titles(db) == before
        # Add a goal again: the same untouched draft, not a second one.
        again = launch.start(db, _user(LEARNER), org_id=1)
        assert again["goal"]["goal_uuid"] == first["goal"]["goal_uuid"]
        # Named, it shows to finish setting up, and the next Add a goal starts a new draft.
        _submit(db, first["run"]["run_uuid"], "title", {"inputs": {"title": {"text": "Get a summer job"}}})
        rows = [row for row in goals.list_my_goals(db, _user(LEARNER)) if row["goal_uuid"] == first["goal"]["goal_uuid"]]
        assert [(row["title"], row["status"]) for row in rows] == [("Get a summer job", "draft")]
        assert launch.start(db, _user(LEARNER), org_id=1)["goal"]["goal_uuid"] != first["goal"]["goal_uuid"]
