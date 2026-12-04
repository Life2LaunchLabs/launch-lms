"""Built-in activities on the activity engine (C-7, DEV-315; PN-78): the interest quiz and the picture sort as plan steps."""

import asyncio

import pytest
from fastapi import HTTPException
from sqlmodel import SQLModel, select

from src.db.goals import GoalStep, StepProgress
from src.db.learning import LearningActivity, LearningPage
from src.db.learning_requests import LearningResponseSubmit
from src.db.life_plans import CareerEntry, EstimateFact, EstimateSource
from src.db.portfolio import (Portfolio, PortfolioLink, PortfolioSection, ProfileTrait, ProjectItem, ProjectItemBlock, TimelineEntry, TimelineEntryBlock,
                              TimelineProjectLink)
from src.db.portfolio_records import PortfolioResult
from src.services import interest_quiz, picture_sort
from src.services.goals import goals, templates
from src.services.learning import runtime
from src.tests.plan_world import _request
from src.tests.test_portfolio import RECORD_TABLES
from src.tests.test_goals import ADMIN, LEARNER, OTHER, _issue, _published, _session as _goal_session, _step, _user

ARTSY = [0, 0, 4, 1, 0, 0] * 5
ALL_YES = {card["key"]: 2 for card in picture_sort.CARDS}


def _session():
    db = _goal_session()
    # What taking an assessment writes: the learner's portfolio and its result, and the careers it ranks.
    tables = [PortfolioSection, PortfolioLink, ProfileTrait, ProjectItem, ProjectItemBlock, TimelineEntry, TimelineEntryBlock, TimelineProjectLink, *RECORD_TABLES, EstimateSource, EstimateFact, CareerEntry]
    SQLModel.metadata.create_all(db.get_bind(), tables=[model.__table__ for model in tables])
    return db


def _plan(db, builtin: str, title: str = "Find your interests"):
    return _published(db, {"type": "activity", "title": title, "config": {"builtin": builtin}}, {"type": "task", "title": "Talk it over"})


def _start(db, goal, title: str = "Find your interests", user: int = LEARNER) -> dict:
    step = _step(goals.get_goal(db, _user(LEARNER), goal.goal_uuid), title)
    return goals.start_activity(db, _user(user), goal.goal_uuid, step["step_uuid"])


def _page(db, run: dict) -> LearningPage:
    activity = db.exec(select(LearningActivity).where(LearningActivity.activity_uuid == run["activity_uuid"])).one()
    return db.exec(select(LearningPage).where(LearningPage.activity_id == activity.id)).one()


def _submit(db, run: dict, answers, user: int = LEARNER):
    payload = LearningResponseSubmit(run_uuid=run["run"]["run_uuid"], page_uuid=_page(db, run).page_uuid, answer={"answers": answers})
    return asyncio.run(runtime.submit_response(_request(), payload, _user(user), db))


def _result(db, user: int = LEARNER) -> PortfolioResult | None:
    db.expire_all()
    portfolio = db.exec(select(Portfolio).where(Portfolio.user_id == user)).first()
    return db.exec(select(PortfolioResult).where(PortfolioResult.portfolio_id == portfolio.id)).first() if portfolio else None


def _progress(db, goal, title: str) -> str:
    db.expire_all()
    step = db.exec(select(GoalStep).where(GoalStep.goal_id == goal.id, GoalStep.title == title)).one()
    row = db.exec(select(StepProgress).where(StepProgress.step_id == step.id)).first()
    return str(getattr(row.status, "value", row.status)) if row else "not_started"


def test_c7_a_new_activity_step_made_with_a_builtin_gets_one_page_asking_it():
    with _session() as db:
        template = _plan(db, "interest_quiz")
        step = template.document["stages"][0]["steps"][0]
        assert step["config"]["builtin"] == "interest_quiz" and step["config"]["activity_uuid"]
        activity = db.exec(select(LearningActivity).where(LearningActivity.activity_uuid == step["config"]["activity_uuid"])).one()
        page = db.exec(select(LearningPage).where(LearningPage.activity_id == activity.id)).one()
        assert page.content["blocks"][0]["kind"] == "assessment" and page.content["blocks"][0]["content"] == {"assessment": "interest_quiz"}
        with pytest.raises(HTTPException):
            templates.create_template(db, _user(ADMIN), 1, {"template": {"title": "Bad"}, "stages": [{"key": "s", "title": "S", "steps": [
                {"type": "activity", "title": "Mystery", "config": {"builtin": "horoscope"}}]}]})


def test_pn78_taking_the_interest_quiz_in_a_plan_writes_the_portfolio_as_taking_it_there_does_and_completes_the_step():
    with _session() as db:
        goal = _issue(db, _plan(db, "interest_quiz"))
        assert _result(db) is None
        run = _start(db, goal)
        after = _submit(db, run, ARTSY)
        assert str(getattr(after.status, "value", after.status)) == "completed"
        result = _result(db)
        assert (result.source, result.source_reference, result.kind) == ("interest_quiz", "onet-mini-ip", "interests")
        assert result.data["scores"] == interest_quiz.score(ARTSY) and result.data["answers"] == ARTSY
        assert _progress(db, goal, "Find your interests") == "completed"
        # The same answers taken from the portfolio give the same result.
        from_portfolio = interest_quiz.take(ARTSY, _user(OTHER), db)
        assert (from_portfolio["result"]["summary"], from_portfolio["scores"]) == (result.summary, result.data["scores"])


def test_pn78_the_picture_sort_works_the_same_way():
    with _session() as db:
        goal = _issue(db, _plan(db, "picture_sort", "Sort the pictures"))
        _submit(db, _start(db, goal, "Sort the pictures"), ALL_YES)
        result = _result(db)
        assert (result.source, result.data["answers"]) == ("picture_sort", ALL_YES)
        assert _progress(db, goal, "Sort the pictures") == "completed"


def test_c7_answers_are_checked_like_the_portfolio_checks_them_and_nothing_is_written_until_they_are_whole():
    with _session() as db:
        goal = _issue(db, _plan(db, "interest_quiz"))
        run = _start(db, goal)
        for bad in (ARTSY[:-1], [5] + ARTSY[1:], {"R": 1}, None):
            with pytest.raises(HTTPException):
                _submit(db, run, bad)
        assert _result(db) is None and _progress(db, goal, "Find your interests") != "completed"


def test_c7_a_result_already_in_the_portfolio_stays_until_the_learner_takes_it_again():
    with _session() as db:
        interest_quiz.take([4] * 30, _user(LEARNER), db)
        goal = _issue(db, _plan(db, "interest_quiz"))
        _start(db, goal)
        assert _result(db).data["answers"] == [4] * 30
        _submit(db, _start(db, goal), ARTSY)
        rows = db.exec(select(PortfolioResult)).all()
        # Still one interest result: the new one, as the portfolio page leaves it.
        assert len(rows) == 1 and rows[0].data["answers"] == ARTSY


def test_c7_another_person_cannot_take_it_for_the_learner_or_write_to_their_portfolio():
    with _session() as db:
        goal = _issue(db, _plan(db, "interest_quiz"))
        with pytest.raises(HTTPException):
            _start(db, goal, user=OTHER)
        run = _start(db, goal)
        with pytest.raises(HTTPException):
            _submit(db, run, ARTSY, user=OTHER)
        with pytest.raises(HTTPException):
            _submit(db, run, ARTSY, user=ADMIN)
        assert _result(db) is None and _result(db, OTHER) is None and _result(db, ADMIN) is None
