"""Built-in activities on the activity engine (C-7, DEV-315; PN-78): the interest quiz and the picture sort as plan steps."""

import asyncio

import pytest
from fastapi import HTTPException
from sqlmodel import SQLModel, select

from src.db.goals import GoalStep, StepProgress
from src.db.learning import LearningActivity, LearningPage, LearningRun
from src.db.learning_requests import LearningPageComplete, LearningResponseSubmit
from src.db.life_plans import CareerEntry, EstimateFact, EstimateSource
from src.db.portfolio import (Portfolio, PortfolioLink, PortfolioSection, ProfileTrait, ProjectItem, ProjectItemBlock, TimelineEntry, TimelineEntryBlock,
                              TimelineProjectLink)
from src.db.portfolio_records import PortfolioResult
from src.services import interest_quiz, pathway_profiler, picture_sort
from src.services.goals import goals, templates
from src.services.learning import assessments, builtin_activities, run_navigation, runtime
from src.services.learning_page_convert import find_question_blocks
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


def _run_row(db, run: dict) -> LearningRun:
    db.expire_all()
    return db.exec(select(LearningRun).where(LearningRun.run_uuid == run["run"]["run_uuid"])).one()


def _pages(db, run: dict) -> list[LearningPage]:
    activity = db.exec(select(LearningActivity).where(LearningActivity.activity_uuid == run["activity_uuid"])).one()
    return list(db.exec(select(LearningPage).where(LearningPage.activity_id == activity.id).order_by(LearningPage.order)).all())


def _choice(answers, block_id: str) -> list[str]:
    """The option ids a learner taps on one block, from the answers as the portfolio takes them."""
    if isinstance(answers, list):  # the interest quiz: item_<n>
        return [str(answers[int(block_id.split("_")[1]) - 1])]
    if "ratings" in answers:  # the pathway profiler
        if block_id.startswith("card_"):
            return [str(answers["ratings"][block_id[5:]])]
        if block_id == "tiebreak":
            return [answers.get("tiebreak") or builtin_activities.KEEP_BOTH]
        if block_id == "worries":
            return list((answers.get("worries") or {}).get("picked") or [])
        return [str(value) for value in answers.get(block_id) or []]
    return [str(answers[block_id[5:]])]  # the picture sort: card_<key>


def _answer(page: LearningPage, answers) -> dict:
    questions = {}
    for block in find_question_blocks(page.content):
        if block["kind"] == "text_input":
            questions[block["id"]] = {"inputs": {"other": {"text": (answers.get("worries") or {}).get("other", "")}}}
        else:
            questions[block["id"]] = {"option_ids": _choice(answers, block["id"])}
    return {"questions": questions}


def _submit(db, run: dict, answers, user: int = LEARNER, stop_before: str | None = None):
    """Play the activity page by page along its route, as the player does: answer each question page, Continue on the
    rest. ``stop_before`` stops at the first page whose title starts with it."""
    last = None
    by_uuid = {page.page_uuid: page for page in _pages(db, run)}
    for _ in range(len(by_uuid) + 1):
        current = run_navigation._run_navigation(db, _run_row(db, run))["current_page_uuid"]
        if not current:
            break
        page = by_uuid[current]
        if stop_before and page.title.startswith(stop_before):
            break
        if find_question_blocks(page.content):
            payload = LearningResponseSubmit(run_uuid=run["run"]["run_uuid"], page_uuid=current, answer=_answer(page, answers))
            last = asyncio.run(runtime.submit_response(_request(), payload, _user(user), db))
        else:
            last = asyncio.run(runtime.complete_page(_request(), LearningPageComplete(run_uuid=run["run"]["run_uuid"], page_uuid=current), _user(user), db))
    return last


def _result(db, user: int = LEARNER) -> PortfolioResult | None:
    db.expire_all()
    portfolio = db.exec(select(Portfolio).where(Portfolio.user_id == user)).first()
    return db.exec(select(PortfolioResult).where(PortfolioResult.portfolio_id == portfolio.id)).first() if portfolio else None


def _progress(db, goal, title: str) -> str:
    db.expire_all()
    step = db.exec(select(GoalStep).where(GoalStep.goal_id == goal.id, GoalStep.title == title)).one()
    row = db.exec(select(StepProgress).where(StepProgress.step_id == step.id)).first()
    return str(getattr(row.status, "value", row.status)) if row else "not_started"


def test_c7_a_builtin_step_is_a_real_activity_with_a_page_per_item_not_a_flow_inside_one_page():
    with _session() as db:
        for builtin, items in (("interest_quiz", len(interest_quiz.ITEMS)), ("picture_sort", len(picture_sort.CARDS))):
            template = _plan(db, builtin)
            step = template.document["stages"][0]["steps"][0]
            assert step["config"]["builtin"] == builtin and step["config"]["activity_uuid"]
            activity = db.exec(select(LearningActivity).where(LearningActivity.activity_uuid == step["config"]["activity_uuid"])).one()
            pages = db.exec(select(LearningPage).where(LearningPage.activity_id == activity.id).order_by(LearningPage.order)).all()
            # A start page, one page per item, and the result: the player counts them like any activity's pages.
            assert len(pages) == items + 2 and activity.settings["builtin"] == builtin
            blocks = [block for page in pages for block in page.content["blocks"]]
            assert not [block for block in blocks if block.get("kind") == "assessment"]
            assert sum(1 for block in blocks if block.get("kind") == "multiple_choice") == items
            assert pages[-1].content["blocks"][-1]["content"]["variant"] == "assessment_result"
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


def test_c7_answers_are_checked_on_each_page_and_nothing_is_written_until_the_last_page():
    with _session() as db:
        goal = _issue(db, _plan(db, "interest_quiz"))
        run = _start(db, goal)
        first = next(page for page in _pages(db, run) if find_question_blocks(page.content))
        for bad in (["5"], ["0", "1"], []):
            with pytest.raises(HTTPException):
                asyncio.run(runtime.submit_response(_request(), LearningResponseSubmit(run_uuid=run["run"]["run_uuid"], page_uuid=first.page_uuid,
                                                                                        answer={"questions": {"item_1": {"option_ids": bad}}}), _user(LEARNER), db))
        # Every item answered, the result page not yet finished: nothing in the portfolio, the step not done.
        _submit(db, run, ARTSY, stop_before="Your interests")
        assert _result(db) is None and _progress(db, goal, "Find your interests") != "completed"
        # The result page shows the card it will save, built by the same code the portfolio saves it with.
        shown = run_navigation._serialize_run(db, _run_row(db, run)).render_context["variables"][builtin_activities.RESULT_VARIABLE]
        card = shown["result"]
        assert card["kind"] == "interests" and card["data"]["template"] == "riasec" and card["data"]["scores"] == interest_quiz.score(ARTSY)
        assert "answers" not in card["data"] and card["source"] == interest_quiz.SOURCE
        _submit(db, run, ARTSY)
        saved = _result(db)
        assert saved.data["answers"] == ARTSY and (saved.summary, saved.data["scores"]) == (card["summary"], card["data"]["scores"])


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


def test_c7_a_builtin_step_made_as_one_page_is_rebuilt_as_pages_even_when_someone_has_a_run_of_it():
    with _session() as db:
        template = _plan(db, "picture_sort")
        older = []
        for key in ("pathway_profiler", "interest_quiz"):
            activity = LearningActivity(activity_uuid=f"learning_activity_old_{key}", goal_template_id=template.id, org_id=template.org_id, title="Old", settings={})
            db.add(activity)
            db.flush()
            db.add(LearningPage(activity_id=activity.id, org_id=template.org_id, page_uuid=f"learning_page_old_{key}", page_type="standard", title="Old",
                                content=assessments.page_content(key)))
            older.append(activity)
        db.add(LearningRun(run_uuid="learning_run_old", activity_id=older[1].id, org_id=template.org_id, user_id=LEARNER))
        db.commit()
        assert builtin_activities.upgrade_older(db) == 2
        db.commit()
        rebuilt = db.exec(select(LearningPage).where(LearningPage.activity_id == older[0].id)).all()
        assert older[0].settings["builtin"] == "pathway_profiler" and len(rebuilt) > 20
        # One someone has a run of gets its pages too (DEV-354): its run had no answers there, so nothing is set aside.
        assert older[1].settings["builtin"] == "interest_quiz"
        assert len(db.exec(select(LearningPage).where(LearningPage.activity_id == older[1].id)).all()) == len(interest_quiz.ITEMS) + 2
        assert builtin_activities.upgrade_older(db) == 0


def _make_older(db, activity: LearningActivity, key: str) -> LearningPage:
    """Turn an activity back into the one-page form built-ins had before C-7: one page asking the whole assessment."""
    for page in db.exec(select(LearningPage).where(LearningPage.activity_id == activity.id)).all():
        db.delete(page)
    activity.settings = {}
    db.add(activity)
    page = LearningPage(activity_id=activity.id, org_id=activity.org_id, page_uuid=f"learning_page_old_{activity.id}", page_type="standard", title="Old",
                        content=assessments.page_content(key))
    db.add(page)
    db.commit()
    return page


def test_dev354_a_plan_learners_already_have_plays_the_profiler_as_its_own_activity_not_a_page_holding_it():
    with _session() as db:
        template = _plan(db, "pathway_profiler", "Find your pathway")
        goal = _issue(db, template)
        version = templates.published_version(db, template)
        played = db.exec(select(LearningActivity).where(LearningActivity.activity_uuid == version.document["stages"][0]["steps"][0]["config"]["activity_uuid"])).one()
        # The learner's goal holds the copy its published version froze, made when the profiler was one page.
        assert played.frozen_from_id is not None
        _make_older(db, played, "pathway_profiler")
        assert builtin_activities.upgrade_older(db) >= 1
        db.commit()
        db.refresh(played)
        pages = db.exec(select(LearningPage).where(LearningPage.activity_id == played.id)).all()
        assert played.settings["builtin"] == "pathway_profiler"
        assert not [block for page in pages for block in page.content["blocks"] if block.get("kind") == "assessment"]
        run = _start(db, goal, "Find your pathway")
        assert run["activity_uuid"] == played.activity_uuid and len(pages) > 20
        # Played page by page, it saves the pathway and completes the step, as a new copy does (PN-78, PN-80).
        ratings = {card["key"]: 5 if card["pathway"] == "care" else 1 for card in pathway_profiler.CARDS}
        _submit(db, run, {"ratings": ratings, "strengths": ["people"], "causes": ["3"]})
        assert _result(db) is not None and _progress(db, goal, "Find your pathway") == "completed"


def test_dev354_answers_given_on_the_older_page_are_kept_and_the_rebuilt_activity_plays_its_pages():
    from src.db.learning import LearningResponseAttempt

    with _session() as db:
        template = _plan(db, "pathway_profiler", "Find your pathway")
        working = db.exec(select(LearningActivity).where(LearningActivity.activity_uuid == template.document["stages"][0]["steps"][0]["config"]["activity_uuid"])).one()
        old = _make_older(db, working, "pathway_profiler")
        run = LearningRun(run_uuid="learning_run_older", activity_id=working.id, org_id=working.org_id, user_id=LEARNER, status="completed")
        db.add(run)
        db.flush()
        db.add(LearningResponseAttempt(attempt_uuid="attempt_older", run_id=run.id, page_id=old.id, user_id=LEARNER, answer={"answers": {"ratings": {}}}))
        db.commit()
        assert builtin_activities.upgrade_older(db) == 1
        db.commit()
        db.expire_all()
        # The answer stays, on the old page, set aside on an activity that names the one it came from.
        attempt = db.exec(select(LearningResponseAttempt).where(LearningResponseAttempt.attempt_uuid == "attempt_older")).one()
        kept = db.get(LearningActivity, db.get(LearningPage, attempt.page_id).activity_id)
        assert kept.id != working.id and kept.settings == {builtin_activities.SUPERSEDED: working.activity_uuid} and kept.goal_template_id is None
        assert db.get(LearningActivity, working.id).settings["builtin"] == "pathway_profiler"
        # Set aside is never rebuilt (which would delete the answer), and nothing is rebuilt twice.
        assert builtin_activities.upgrade_older(db) == 0
        assert db.exec(select(LearningResponseAttempt).where(LearningResponseAttempt.attempt_uuid == "attempt_older")).first() is not None


def test_pn78_taking_it_from_the_portfolio_plays_the_same_pages_and_saves_the_same_result():
    with _session() as db:
        started = builtin_activities.start_standalone(db, _user(LEARNER), "interest_quiz")
        run = {"activity_uuid": started["activity"]["activity_uuid"], "run": started["run"]}
        assert len(started["activity"]["pages"]) == len(interest_quiz.ITEMS) + 2 and started["run"]["goal_id"] is None
        # Resuming gives the same run until it's finished.
        assert builtin_activities.start_standalone(db, _user(LEARNER), "interest_quiz")["run"]["run_uuid"] == started["run"]["run_uuid"]
        with pytest.raises(HTTPException):
            _submit(db, run, ARTSY, user=OTHER)
        _submit(db, run, ARTSY)
        assert _result(db).data["answers"] == ARTSY and _result(db, OTHER) is None
        # Taking it again is a new run.
        assert builtin_activities.start_standalone(db, _user(LEARNER), "interest_quiz")["run"]["run_uuid"] != started["run"]["run_uuid"]
        with pytest.raises(HTTPException):
            builtin_activities.start_standalone(db, _user(LEARNER), "horoscope")


# ---- PN-79: a built-in step the learner already has a result for -------------------------------------------------------


def _keep(db, goal, title: str = "Find your interests", user: int = LEARNER) -> dict:
    from src.services.goals import builtin_results

    step = _step(goals.get_goal(db, _user(LEARNER), goal.goal_uuid), title)
    return builtin_results.keep(db, _user(user), goal.goal_uuid, step["step_uuid"])


def test_pn79_a_builtin_step_shows_the_result_the_learner_already_has_from_the_portfolio():
    with _session() as db:
        goal = _issue(db, _plan(db, "interest_quiz"))
        # No result yet: the step plays as usual, with nothing to keep.
        assert "kept_result" not in _step(goals.get_goal(db, _user(LEARNER), goal.goal_uuid), "Find your interests")["reference"]
        taken = interest_quiz.take(ARTSY, _user(LEARNER), db)["result"]
        reference = _step(goals.get_goal(db, _user(LEARNER), goal.goal_uuid), "Find your interests")["reference"]
        assert reference["builtin"] == "interest_quiz"
        kept = reference["kept_result"]
        assert kept["kind"] == "interests" and kept["result"]["result_uuid"] == taken["result_uuid"] and kept["result"]["summary"] == taken["summary"]


def test_pn79_the_pathway_step_shows_the_saved_pathway_too():
    from src.tests.test_pathway_profiler import BUILDER

    with _session() as db:
        goal = _issue(db, _plan(db, "pathway_profiler", "Find your pathway"))
        pathway_profiler.take(BUILDER, _user(LEARNER), db)
        kept = _step(goals.get_goal(db, _user(LEARNER), goal.goal_uuid), "Find your pathway")["reference"]["kept_result"]
        assert kept["kind"] == "pathway" and kept["result"]["source"] == pathway_profiler.SOURCE


def test_pn79_keep_it_completes_the_step_without_playing_it_and_leaves_the_result_as_it_was():
    with _session() as db:
        goal = _issue(db, _plan(db, "interest_quiz"))
        interest_quiz.take(ARTSY, _user(LEARNER), db)
        view = _keep(db, goal)
        assert _progress(db, goal, "Find your interests") == "completed"
        assert _result(db).data["answers"] == ARTSY and len(db.exec(select(PortfolioResult)).all()) == 1
        # A done step no longer offers it, and keeping twice is refused.
        assert "kept_result" not in _step(view, "Find your interests")["reference"]
        with pytest.raises(HTTPException) as again:
            _keep(db, goal)
        assert again.value.status_code == 409


def test_pn79_take_it_again_plays_the_activity_and_replaces_the_result():
    with _session() as db:
        goal = _issue(db, _plan(db, "interest_quiz"))
        interest_quiz.take([4] * 30, _user(LEARNER), db)
        _submit(db, _start(db, goal), ARTSY)
        assert _progress(db, goal, "Find your interests") == "completed" and _result(db).data["answers"] == ARTSY


def test_pn79_keep_it_needs_a_result_and_a_builtin_step():
    with _session() as db:
        goal = _issue(db, _plan(db, "interest_quiz"))
        with pytest.raises(HTTPException) as none_yet:
            _keep(db, goal)
        assert none_yet.value.status_code == 409 and _progress(db, goal, "Find your interests") != "completed"
        interest_quiz.take(ARTSY, _user(LEARNER), db)
        with pytest.raises(HTTPException) as not_builtin:
            _keep(db, goal, "Talk it over")
        assert not_builtin.value.status_code == 422


def test_pn79_only_the_learner_sees_their_result_on_the_step_or_keeps_it_for_them():
    with _session() as db:
        goal = _issue(db, _plan(db, "interest_quiz"))
        interest_quiz.take(ARTSY, _user(LEARNER), db)
        # Staff on the goal don't get the learner's result through the step.
        assert "kept_result" not in _step(goals.get_goal(db, _user(ADMIN), goal.goal_uuid), "Find your interests")["reference"]
        # Neither staff nor another person can keep it for them, and the step stays open.
        for user in (ADMIN, OTHER):
            with pytest.raises(HTTPException) as refused:
                _keep(db, goal, user=user)
            assert refused.value.status_code in (403, 404)
        assert _progress(db, goal, "Find your interests") != "completed"


def test_pn79_another_persons_result_is_never_offered_on_this_learners_step():
    with _session() as db:
        goal = _issue(db, _plan(db, "interest_quiz"))
        interest_quiz.take(ARTSY, _user(OTHER), db)
        assert "kept_result" not in _step(goals.get_goal(db, _user(LEARNER), goal.goal_uuid), "Find your interests")["reference"]
        with pytest.raises(HTTPException):
            _keep(db, goal)
