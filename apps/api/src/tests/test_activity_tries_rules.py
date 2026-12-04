"""Activity steps on the goal page: waiting for review (PN-61), and the score, tries left and best score (PN-62)."""

from sqlmodel import select

from src.db.learning import LearningRun, LearningRunStatus
from src.services.goals import completion, goals
from src.tests.test_goals import LEARNER, _session, _step, _user
from src.tests.test_learning_grading_rules import _answer, _choice, _world

TWO_PAGES = [[_choice("q1", ["a", "b"], ["a"])], [_choice("q2", ["a", "b"], ["a"])]]


def _quiz(db, goal) -> dict:
    return _step(goals.get_goal(db, _user(LEARNER), goal.goal_uuid), "Quiz")


def _restart(db, goal, quiz) -> dict:
    return goals.start_activity(db, _user(LEARNER), goal.goal_uuid, quiz["step_uuid"])["run"]


def test_pn61_an_activity_turned_in_for_review_says_it_is_waiting():
    with _session() as db:
        goal, quiz, run_uuid = _world(db, {}, TWO_PAGES)
        run = db.exec(select(LearningRun).where(LearningRun.run_uuid == run_uuid)).one()
        run.status = LearningRunStatus.COMPLETED
        run.data = {**(run.data or {}), "completion_result": {"passed": False, "reason": "pending_manual_grades", "pending_manual_grades": 1}}
        db.add(run)
        db.commit()
        completion.on_run_changed(db, run)
        step = _quiz(db, goal)
        assert step["status"] == "submitted" and step["state"] == "waiting"


def test_pn62_the_step_shows_the_score_and_how_many_tries_are_left():
    with _session() as db:
        goal, quiz, run_uuid = _world(db, {"max_tries": 3, "minimum_score_percent": 100}, TWO_PAGES)
        _answer(db, run_uuid, 0, "q1", ["a"])
        _answer(db, run_uuid, 1, "q2", ["b"])
        result = _quiz(db, goal)["reference"]["result"]
        assert result["score_percent"] == 50.0 and result["pass_mark"] == 100
        assert result["tries_used"] == 1 and result["tries_left"] == 2 and result["can_retry"] is True
        _restart(db, goal, quiz)
        result = _quiz(db, goal)["reference"]["result"]
        assert result["retrying"] is True and result["tries_used"] == 2 and result["tries_left"] == 1 and result["can_retry"] is False


def test_pn62_the_learner_can_try_again_only_while_tries_remain():
    with _session() as db:
        goal, quiz, run_uuid = _world(db, {"max_tries": 2, "minimum_score_percent": 100}, TWO_PAGES)
        for _ in range(2):
            _answer(db, run_uuid, 0, "q1", ["b"])
            _answer(db, run_uuid, 1, "q2", ["b"])
            restarted = _restart(db, goal, quiz)
        # The second try was the last: opening it again does not start a third.
        assert restarted["navigation"]["completed"] == 2
        result = _quiz(db, goal)["reference"]["result"]
        assert result["tries_left"] == 0 and result["can_retry"] is False and result["passed"] is False


def test_pn62_the_best_score_counts():
    with _session() as db:
        goal, quiz, run_uuid = _world(db, {"minimum_score_percent": 50}, [[_choice("q1", ["a", "b"], ["a"])], [_choice("q2", ["a", "b"], ["a"])],
                                                                            [_choice("q3", ["a", "b"], ["a"])], [_choice("q4", ["a", "b"], ["a"])]])
        for page, block, choice in ((0, "q1", "a"), (1, "q2", "b"), (2, "q3", "b"), (3, "q4", "b")):
            _answer(db, run_uuid, page, block, [choice])
        _restart(db, goal, quiz)
        for page, block in ((0, "q1"), (1, "q2"), (2, "q3"), (3, "q4")):
            run = _answer(db, run_uuid, page, block, ["b"])
        result = run.navigation["result"]
        assert result["score_percent"] == 0.0 and result["best_score_percent"] == 25.0 and result["passed"] is False
        _restart(db, goal, quiz)
        for page, block, choice in ((0, "q1", "a"), (1, "q2", "a"), (2, "q3", "b"), (3, "q4", "b")):
            run = _answer(db, run_uuid, page, block, [choice])
        assert run.status == LearningRunStatus.COMPLETED and run.navigation["result"]["best_score_percent"] == 50.0
