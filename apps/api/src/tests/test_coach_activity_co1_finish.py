"""CO-1's finishing and staff rules inside the CO-8 thread (DEV-301): what an activity made and where it went (CH-16),
and the learner's answers for staff (CH-19)."""

from __future__ import annotations

from copy import deepcopy

import pytest
from fastapi import HTTPException
from sqlmodel import select

from src.db.goals import GoalStep, GoalTemplate, TemplateSave
from src.db.portfolio import Portfolio, ProjectItem
from src.db.portfolio_records import PortfolioResult
from src.routers import goal_templates as template_routes
from src.services.coach import activity_runs
from src.services.coach.activity_turns import Turn
from src.services.goals import templates
from src.tests.test_coach_activity_thread import SCRIPT, _coach, _do, _get, _plan, _to_card
from src.tests.test_coach_activity_script import BUILDER, OUTSIDER, _coach_step, _save, _session
from src.tests.test_goals import ADMIN, LEARNER, OTHER, _issue, _user


def _save_step_config(db, user, change: dict):
    """The builder saves the plan with this added to its one step's config, through the plan's save route."""
    template = db.exec(select(GoalTemplate)).one()
    view = template_routes.api_template(template.template_uuid, 1, db, _user(user))
    document = deepcopy(view["document"])  # as a request would send it, not the stored dict itself
    step = document["stages"][0]["steps"][0]
    step["config"] = {**step["config"], **change}
    return template_routes.api_save_template(template.template_uuid, 1, TemplateSave(document=document), db, _user(user))


def _plan_that_goes_into(db, outcome: dict):
    uuid = _coach_step(db)
    _save_step_config(db, BUILDER, {"outcome": outcome})
    _save(db, BUILDER, uuid, SCRIPT)
    template = db.exec(select(GoalTemplate)).one()
    templates.publish(db, _user(ADMIN), 1, template.template_uuid, "First")
    goal = _issue(db, templates.template_or_404(db, 1, template.template_uuid))
    return goal.goal_uuid, db.exec(select(GoalStep).where(GoalStep.goal_id == goal.id)).one().step_uuid


@pytest.fixture(autouse=True)
def _no_rate_limit(monkeypatch):
    monkeypatch.setattr(activity_runs, "_rate_limited", lambda user_id: False)


async def _finish(db, plan, words="Friends"):
    await _to_card(db, plan)
    for beat, value in (("think", ["Music", "Friends"]), ("feel", 4), ("words", words)):
        await _do(db, LEARNER, plan, "answer", beat_id=beat, value=value)
        await _do(db, LEARNER, plan, "done", beat_id=beat)
    return await _do(db, LEARNER, plan, "next")  # the end moment's Done


def _results(db, user_id):
    portfolio = db.exec(select(Portfolio).where(Portfolio.user_id == user_id)).first()
    return db.exec(select(PortfolioResult).where(PortfolioResult.portfolio_id == portfolio.id)).all() if portfolio else []


async def test_ch16_finishing_adds_what_it_made_to_what_im_like_and_says_where_it_went(monkeypatch):
    _coach(monkeypatch)
    with _session() as db:
        plan = _plan(db)
        view = await _finish(db, plan)
        went = view["result"]["went"]
        assert went[0]["where"] == "what_im_like" and went[0]["title"] == "My inner world"
        assert went[0]["items"][:2] == ["Music", "Friends"] and "Life after school: 4 of 5" in went[0]["items"]
        [result] = _results(db, LEARNER)
        assert result.name == "My inner world" and result.source == "coach_activity" and "Music" in result.summary


async def test_ch16_doing_it_again_updates_the_same_result_instead_of_adding_another(monkeypatch):
    _coach(monkeypatch)
    with _session() as db:
        plan = _plan(db)
        await _finish(db, plan)
        await _do(db, LEARNER, plan, "again")
        await _finish(db, plan, words="Family")
        [result] = _results(db, LEARNER)
        assert "Family" in result.summary


@pytest.mark.parametrize("kind", ["project", "experience"])
async def test_ch16_a_coach_activity_step_saved_naming_a_portfolio_outcome_gets_one_made_from_the_answers(kind, monkeypatch):
    _coach(monkeypatch)
    with _session() as db:
        plan = _plan_that_goes_into(db, {"kind": kind})
        assert db.exec(select(GoalStep).where(GoalStep.step_uuid == plan[1])).one().config["outcome"] == {"kind": kind}
        view = await _finish(db, plan)
        assert [item["where"] for item in view["result"]["went"]] == ["what_im_like", kind]
        if kind == "project":
            [project] = db.exec(select(ProjectItem)).all()
            assert project.title == "My inner world"


async def test_ch16_only_a_coach_activity_can_name_a_portfolio_outcome():
    with _session() as db:
        _coach_step(db)
        _save_step_config(db, BUILDER, {"coach": None})
        with pytest.raises(HTTPException) as error:
            _save_step_config(db, BUILDER, {"outcome": {"kind": "project"}})
        assert error.value.status_code == 422


async def test_ch16_what_it_made_goes_only_into_the_learners_own_portfolio(monkeypatch):
    _coach(monkeypatch)
    with _session() as db:
        plan = _plan(db)
        await _finish(db, plan)
        assert _results(db, LEARNER) and not _results(db, ADMIN) and not _results(db, OTHER)


async def test_ch19_staff_see_each_question_and_answer_the_side_questions_and_what_it_made(monkeypatch):
    _coach(monkeypatch, Turn("Usually yes, but you can start now.", "curious", side=True))
    with _session() as db:
        plan = _plan(db)
        await _to_card(db, plan)
        await _do(db, LEARNER, plan, "say", text="do you need college for that?")
        await _do(db, LEARNER, plan, "back")
        for beat, value in (("think", ["Music"]), ("feel", 4), ("words", "Friends")):
            await _do(db, LEARNER, plan, "answer", beat_id=beat, value=value)
            await _do(db, LEARNER, plan, "done", beat_id=beat)
        await _do(db, LEARNER, plan, "next")
        answers = _get(db, ADMIN, plan)["answers"]
        rows = answers["rows"]
        assert rows[0] == {"kind": "answer", "number": 1, "answer_type": "pick_some", "type": "Pick some", "question": "What do you think about most?", "sentence": None,
                           "items": ["Music"], "note": None, "picks": 2}
        assert rows[1] == {"kind": "side", "asked": "do you need college for that?", "reply": "Usually yes, but you can start now."}
        assert [row.get("question") for row in rows[2:]] == ["How does life after school feel?", "Why it feels that way", "Which matters more to you right now? And why?"]
        assert rows[-1]["type"] == "Typed" and rows[-1]["items"] == ["Friends"]
        assert answers["went"][0]["where"] == "what_im_like"


async def test_ch19_the_learner_gets_their_thread_not_the_staff_answers_view(monkeypatch):
    _coach(monkeypatch)
    with _session() as db:
        plan = _plan(db)
        await _to_card(db, plan)
        assert _get(db, LEARNER, plan)["answers"] is None


@pytest.mark.parametrize("user", [OTHER, OUTSIDER])
async def test_ch19_another_learner_or_another_organization_cannot_see_the_answers(user, monkeypatch):
    _coach(monkeypatch)
    with _session() as db:
        plan = _plan(db)
        await _finish(db, plan)
        with pytest.raises(HTTPException) as error:
            _get(db, user, plan)
        assert error.value.status_code in (403, 404)
