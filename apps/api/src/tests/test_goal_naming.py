"""New goal round 1 (Henry, 2026-12-08): a goal set up without a name waits for one.

Named after what each test proves: Skip to my goal leaves the goal marked unnamed under a stand-in title, and any
rename ends the mark; a goal the learner named is never unnamed, even one they called "My new goal".
"""

from sqlmodel import select

from src.db.goals import Goal, GoalUpdate
from src.services.coach import goal_setup
from src.services.goals import goals, launch
from src.services.goals.naming import UNNAMED_TITLE
from src.tests.test_goal_setup_coach import _act
from src.tests.test_goals import LEARNER, _session, _user


def _skipped(db) -> str:
    goal_uuid = launch.start(db, _user(LEARNER), org_id=1)["goal"]["goal_uuid"]
    _act(db, LEARNER, goal_uuid, "start")
    _act(db, LEARNER, goal_uuid, "wrap")
    goal_setup.finish(db, _user(LEARNER), goal_uuid)
    return goal_uuid


def _view(db, goal_uuid: str) -> dict:
    db.expire_all()
    return goals.goal_dict(db, db.exec(select(Goal).where(Goal.goal_uuid == goal_uuid)).one(), LEARNER)


def test_a_goal_set_up_without_a_name_is_unnamed_until_it_is_renamed():
    with _session() as db:
        goal_uuid = _skipped(db)
        view = _view(db, goal_uuid)
        assert (view["title"], view["unnamed"]) == (UNNAMED_TITLE, True)
        assert next(row for row in goals.list_my_goals(db, _user(LEARNER)) if row["goal_uuid"] == goal_uuid)["unnamed"] is True
        goals.update_goal(db, _user(LEARNER), goal_uuid, GoalUpdate(title="Get a job after school"))
        assert _view(db, goal_uuid)["unnamed"] is False


def test_a_goal_the_learner_named_is_never_unnamed_even_with_the_stand_in_title():
    with _session() as db:
        goal_uuid = launch.start(db, _user(LEARNER), org_id=1)["goal"]["goal_uuid"]
        goals.update_goal(db, _user(LEARNER), goal_uuid, GoalUpdate(title=UNNAMED_TITLE))
        assert _view(db, goal_uuid)["unnamed"] is False
