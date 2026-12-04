"""PL-12 (DEV-300): Complete… steps that send learners to finish something elsewhere in the app.

Tests are named after the rules they prove (PB-32 to PB-39).
"""

import pytest
from fastapi import HTTPException
from sqlmodel import select

from src.db.goals import Goal
from src.db.life_plans import LifePlan
from src.db.portfolio import Portfolio, TimelineEntry
from src.services.goals import complete_steps, completion, goals, plan_access, portfolio_steps, templates
from src.tests.test_goals import ADMIN, LEARNER, NOW, OTHER, _document, _issue, _published, _session, _step, _user


def _offered(db, template, access: str = "open"):
    plan_access.set_access(db, int(template.id), 1, access, None)
    db.commit()


def _cpr(db, access: str = "open"):
    """The other plan: two stages, four weeks each."""
    created = templates.create_template(db, _user(ADMIN), 1, {"template": {"title": "CPR and First Aid"}, "stages": [
        {"key": "learn", "title": "Learn the basics", "duration_weeks": 4, "steps": [{"key": "a", "type": "step", "title": "Watch the video"}]},
        {"key": "practice", "title": "Hands-on practice", "duration_weeks": 4, "steps": [{"key": "b", "type": "step", "title": "Practice"}, {"key": "c", "type": "step", "title": "Get checked"}]},
    ]})
    templates.publish(db, _user(ADMIN), 1, created["template_uuid"], "First")
    template = templates.template_or_404(db, 1, created["template_uuid"])
    _offered(db, template, access)
    return template


def _finish(template) -> dict:
    return {"key": "cpr", "type": "complete", "title": "Finish CPR and First Aid first", "config": {"kind": "plan", "template_uuid": template.template_uuid}}


def _life_plan(db, user_id: int = LEARNER) -> None:
    LifePlan.__table__.create(db.get_bind(), checkfirst=True)
    db.add(LifePlan(plan_uuid="lifeplan_1", user_id=user_id, document={"phases": [{"id": "senior", "title": "Senior year", "goals": []}]}, revision=1, creation_date=NOW, update_date=NOW))
    db.commit()


def test_pb34_builders_pick_from_plans_learners_can_find_and_start_in_discover():
    with _session() as db:
        cpr = _cpr(db)
        hidden = _cpr(db, access="invite")
        choices = complete_steps.plan_choices(db, _user(ADMIN), 1)
        assert [row["title"] for row in choices] == ["CPR and First Aid"] and choices[0]["template_uuid"] == cpr.template_uuid
        assert (choices[0]["stages"], choices[0]["weeks"], choices[0]["offered_by"]) == (2, 8, "Studio")
        assert hidden.template_uuid not in {row["template_uuid"] for row in choices}


def test_pb34_api_a_step_cant_be_pointed_at_a_plan_learners_cant_find_and_a_learner_cant_list_the_choices():
    with _session() as db:
        hidden = _cpr(db, access="invite")
        created = templates.create_template(db, _user(ADMIN), 1, _document({"key": "intro", "type": "step", "title": "Intro"}))
        with pytest.raises(HTTPException) as refused:
            templates.save_template(db, _user(ADMIN), 1, created["template_uuid"], _document(_finish(hidden)))
        assert refused.value.status_code == 422
        with pytest.raises(HTTPException) as learner:
            complete_steps.plan_choices(db, _user(LEARNER), 1)
        assert learner.value.status_code == 403


def test_pb34_a_step_whose_plan_leaves_discover_keeps_saving_and_learners_who_started_keep_going():
    with _session() as db:
        cpr = _cpr(db)
        created = templates.create_template(db, _user(ADMIN), 1, _document(_finish(cpr)))
        _offered(db, cpr, "invite")
        # The builder can still save the draft; the step is marked to check (web) rather than refused.
        saved = templates.save_template(db, _user(ADMIN), 1, created["template_uuid"], created["document"])
        assert saved["document"]["stages"][0]["steps"][0]["config"]["template_uuid"] == cpr.template_uuid
        assert cpr.template_uuid not in {row["template_uuid"] for row in complete_steps.plan_choices(db, _user(ADMIN), 1)}


def test_pb35_pb37_learners_see_what_the_other_plan_takes_and_then_how_far_along_they_are():
    with _session() as db:
        cpr = _cpr(db)
        goal = _issue(db, _published(db, _finish(cpr)))
        step = _step(goals.get_goal(db, _user(LEARNER), goal.goal_uuid), "Finish CPR and First Aid first")
        reference = step["reference"]
        assert reference["offered_by"] == "Studio" and reference["weeks"] == 8 and reference["can_start"] is True
        assert [(stage["title"], stage["steps"]) for stage in reference["stages"]] == [("Learn the basics", 1), ("Hands-on practice", 2)]
        assert reference["goal"] is None
        _life_plan(db)
        complete_steps.start_plan(db, _user(LEARNER), goal.goal_uuid, step["step_uuid"])
        own = db.exec(select(Goal).where(Goal.template_id == cpr.id, Goal.subject_user_id == LEARNER)).one()
        first = _step(goals.get_goal(db, _user(LEARNER), own.goal_uuid), "Watch the video")
        completion._auto(db, db.exec(select(completion.GoalStep).where(completion.GoalStep.step_uuid == first["step_uuid"])).one(), completion.StepStatus.COMPLETED)
        db.commit()
        progress = _step(goals.get_goal(db, _user(LEARNER), goal.goal_uuid), "Finish CPR and First Aid first")["reference"]["goal"]
        assert progress["goal_uuid"] == own.goal_uuid and (progress["done"], progress["total"]) == (1, 3)
        assert (progress["stage_index"], progress["stage_count"], progress["stage_title"]) == (2, 2, "Hands-on practice")


def test_pb36_api_get_started_adds_the_plan_to_the_learners_phase_and_only_the_learner_can():
    with _session() as db:
        cpr = _cpr(db)
        goal = _issue(db, _published(db, _finish(cpr)))
        step_uuid = _step(goals.get_goal(db, _user(LEARNER), goal.goal_uuid), "Finish CPR and First Aid first")["step_uuid"]
        _life_plan(db)
        # Someone else can't start it for them, even an admin.
        for someone in (OTHER, ADMIN):
            with pytest.raises(HTTPException) as refused:
                complete_steps.start_plan(db, _user(someone), goal.goal_uuid, step_uuid)
            assert refused.value.status_code in (403, 404)
        started = complete_steps.start_plan(db, _user(LEARNER), goal.goal_uuid, step_uuid)
        assert started["status"] == "joined"
        phase = db.exec(select(LifePlan).where(LifePlan.user_id == LEARNER)).one().document["phases"][0]
        assert phase["goals"] == [started["goal_uuid"]]
        # Starting again brings back the same goal.
        assert complete_steps.start_plan(db, _user(LEARNER), goal.goal_uuid, step_uuid)["goal_uuid"] == started["goal_uuid"]


def test_pb36_api_a_plan_that_left_discover_cant_be_started_from_the_step():
    with _session() as db:
        cpr = _cpr(db)
        goal = _issue(db, _published(db, _finish(cpr)))
        step_uuid = _step(goals.get_goal(db, _user(LEARNER), goal.goal_uuid), "Finish CPR and First Aid first")["step_uuid"]
        _offered(db, cpr, "invite")
        with pytest.raises(HTTPException) as refused:
            complete_steps.start_plan(db, _user(LEARNER), goal.goal_uuid, step_uuid)
        assert refused.value.status_code == 403


def test_pb38_the_step_finishes_on_its_own_when_the_other_plan_is_finished():
    with _session() as db:
        cpr = _cpr(db)
        goal = _issue(db, _published(db, _finish(cpr), {"key": "later", "type": "step", "title": "Later"}))
        own = _issue(db, cpr)
        completion.on_plan_finished(db, own)
        db.commit()
        assert _step(goals.get_goal(db, _user(LEARNER), goal.goal_uuid), "Finish CPR and First Aid first")["status"] == "completed"


def test_pb38_pb39_a_counted_portfolio_step_can_count_only_whats_added_after_it_opens():
    with _session() as db:
        TimelineEntry.__table__.create(db.get_bind(), checkfirst=True)
        portfolio = Portfolio(portfolio_uuid="portfolio_2", user_id=LEARNER, creation_date=NOW, update_date=NOW)
        db.add(portfolio)
        db.commit()
        db.add(TimelineEntry(timeline_uuid="t_old", portfolio_id=portfolio.id, title="Old job", slug="old-job", entry_type="employment", creation_date="2020-01-01T00:00:00+00:00", update_date=NOW))
        db.commit()
        step = {"key": "exp", "type": "complete", "title": "Add 1 experience to your timeline", "config": {"kind": "portfolio", "part": "timeline", "count": 1}}
        counted = _issue(db, _published(db, step))
        fresh = _issue(db, _published(db, {**step, "config": {**step["config"], "only_new": True}}))
        portfolio_steps.check_goal(db, counted)
        portfolio_steps.check_goal(db, fresh)
        assert _step(goals.get_goal(db, _user(LEARNER), counted.goal_uuid), step["title"])["status"] == "completed"
        assert _step(goals.get_goal(db, _user(LEARNER), fresh.goal_uuid), step["title"])["status"] != "completed"
        db.add(TimelineEntry(timeline_uuid="t_new", portfolio_id=portfolio.id, title="Volunteer shift", slug="volunteer-shift", entry_type="volunteering", creation_date="2999-01-01T00:00:00+00:00", update_date=NOW))
        db.commit()
        portfolio_steps.check_goal(db, fresh)
        assert _step(goals.get_goal(db, _user(LEARNER), fresh.goal_uuid), step["title"])["status"] == "completed"


def test_pb44_coach_gets_the_builders_note_on_what_to_help_with():
    from src.services.goals.coach_context import _step_fact

    with _session() as db:
        step = {"key": "exp", "type": "complete", "title": "Add 2 experiences to your timeline",
                "config": {"kind": "portfolio", "part": "timeline", "count": 2, "coach_note": "Help them think of jobs, teams and volunteering."}}
        goal = _issue(db, _published(db, step))
        row = db.exec(select(completion.GoalStep).where(completion.GoalStep.goal_id == goal.id)).one()
        assert _step_fact(db, row, None, goal)["coach_note"] == "Help them think of jobs, teams and volunteering."


def test_pb38_pb39_only_new_counts_what_is_added_after_the_step_opens_whatever_shape_the_times_are_stored_in():
    with _session() as db:
        TimelineEntry.__table__.create(db.get_bind(), checkfirst=True)
        portfolio = Portfolio(portfolio_uuid="portfolio_3", user_id=LEARNER, creation_date=NOW, update_date=NOW)
        db.add(portfolio)
        db.commit()
        step = {"key": "exp", "type": "complete", "title": "Add 1 experience to your timeline", "config": {"kind": "portfolio", "part": "timeline", "count": 1, "only_new": True}}
        goal = _issue(db, _published(db, step))
        row = db.exec(select(completion.GoalStep).where(completion.GoalStep.goal_id == goal.id)).one()
        progress = completion.progress_view(db, row)
        # The step opened at 15:15 (stored with a "T" and a time zone); the learner adds one at 15:17 (stored with a space).
        progress.creation_date = "2026-12-04T15:15:02.123456+00:00"
        db.add(progress)
        db.add(TimelineEntry(timeline_uuid="t_before", portfolio_id=portfolio.id, title="Before", slug="before", entry_type="employment", creation_date="2026-12-04 15:14:00", update_date=NOW))
        db.commit()
        portfolio_steps.check_goal(db, goal)
        assert _step(goals.get_goal(db, _user(LEARNER), goal.goal_uuid), step["title"])["status"] != "completed"
        db.add(TimelineEntry(timeline_uuid="t_after", portfolio_id=portfolio.id, title="After", slug="after", entry_type="volunteering", creation_date="2026-12-04 15:17:34", update_date=NOW))
        db.commit()
        portfolio_steps.check_goal(db, goal)
        assert _step(goals.get_goal(db, _user(LEARNER), goal.goal_uuid), step["title"])["status"] == "completed"


def test_pb38_a_step_counting_only_new_ones_finishes_on_its_own_once_enough_are_added():
    with _session() as db:
        TimelineEntry.__table__.create(db.get_bind(), checkfirst=True)
        portfolio = Portfolio(portfolio_uuid="portfolio_4", user_id=LEARNER, creation_date=NOW, update_date=NOW)
        db.add(portfolio)
        db.commit()
        step = {"key": "exp", "type": "complete", "title": "Add 1 experience to your timeline", "config": {"kind": "portfolio", "part": "timeline", "count": 1, "only_new": True}}
        goal = _issue(db, _published(db, step))
        row = db.exec(select(completion.GoalStep).where(completion.GoalStep.goal_id == goal.id)).one()
        # No progress is stored for the step yet: the learner hasn't touched it.
        assert db.exec(select(completion.StepProgress).where(completion.StepProgress.step_id == row.id)).all() == []
        goal.creation_date = "2026-12-04T15:15:02+00:00"
        db.add(goal)
        db.add(TimelineEntry(timeline_uuid="t_new", portfolio_id=portfolio.id, title="Summer job", slug="summer-job", entry_type="employment", creation_date="2026-12-04 15:17:34", update_date=NOW))
        db.commit()
        portfolio_steps.check_goal(db, goal)
        db.commit()
        assert _step(goals.get_goal(db, _user(LEARNER), goal.goal_uuid), step["title"])["status"] == "completed"
