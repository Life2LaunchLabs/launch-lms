"""The 16 starter plans (C-6, DEV-314; PN-70 to PN-77): seeded as drafts in the owner organization."""

from sqlmodel import select

from src.db.goals import GOAL_ICONS, GoalTemplate
from src.db.learning import LearningActivity
from src.services.goals import starter_plans, templates
from src.tests.test_builtin_activities import _session

LETTERS = "abcdefghijklmnop"


def _steps(plan: dict) -> list[dict]:
    return [step for stage in plan["document"]["stages"] for step in stage["steps"]]


def test_pn70_there_are_16_starter_plans_one_per_letter_on_the_starter_plans_page():
    plans = starter_plans.plans()
    assert [plan["letter"] for plan in plans] == list(LETTERS)
    assert len({plan["document"]["template"]["title"] for plan in plans}) == 16
    assert all(plan["icon"] in GOAL_ICONS for plan in plans)


def test_pn73_each_is_two_stages_opening_with_welcome_then_the_profiler_five_or_six_steps_after_welcome_ending_with_whats_next():
    for plan in starter_plans.plans():
        assert len(plan["document"]["stages"]) == 2, plan["letter"]
        steps = _steps(plan)
        assert steps[0]["config"] == {"builtin": "welcome"}  # Henry 2026-12-08: the sign-up chat is every starter plan's first step
        assert 5 <= len(steps[1:]) <= 6, plan["letter"]
        assert steps[1]["config"] == {"builtin": "pathway_profiler"}
        assert steps[-1]["key"] == "whats_next"
        assert len({step["key"] for step in steps}) == len(steps), plan["letter"]


def test_pn73_a_starter_plan_never_sets_a_due_date_or_requires_one():
    for plan in starter_plans.plans():
        for step in _steps(plan):
            assert "due_date" not in step["config"]
            assert all(not part["required"] for part in step["config"].get("parts", []) if part["kind"] == "date"), (plan["letter"], step["key"])


def test_pn75_finish_elsewhere_steps_only_use_resources_next_phase_or_budget():
    targets = {step["config"]["target"] for plan in starter_plans.plans() for step in _steps(plan) if step["type"] == "complete"}
    assert targets and targets <= {"resources", "next_phase", "budget"}
    links = [link["url"] for plan in starter_plans.plans() for step in _steps(plan) for link in step["config"].get("look_at", [])]
    assert links and all(url.startswith("/") or url.startswith("https://") for url in links)


def test_pn77_seeding_makes_16_unpublished_drafts_in_the_owner_org_and_never_overwrites_an_edited_one():
    with _session() as db:
        made = starter_plans.sync_starter_plans(db)
        assert sorted(t.template_uuid for t in made) == [f"starter_plan_{letter}" for letter in LETTERS]
        for template in made:
            assert template.org_id == 1
            assert templates.published_version(db, template) is None
            assert template.system_type in (None, "")
        a = db.exec(select(GoalTemplate).where(GoalTemplate.template_uuid == "starter_plan_a")).one()
        assert a.title == "Find what you're into"
        # The profiler step made its activity.
        assert db.exec(select(LearningActivity).where(LearningActivity.title == "Pathway profiler")).first() is not None
        # An admin's edit stays; a later sync only fills in what's missing.
        a.title = "Edited by a platform admin"
        db.add(a)
        db.delete(db.exec(select(GoalTemplate).where(GoalTemplate.template_uuid == "starter_plan_p")).one())
        db.commit()
        again = starter_plans.sync_starter_plans(db)
        assert [t.template_uuid for t in again] == ["starter_plan_p"]
        assert db.exec(select(GoalTemplate).where(GoalTemplate.template_uuid == "starter_plan_a")).one().title == "Edited by a platform admin"
        assert len(db.exec(select(GoalTemplate).where(GoalTemplate.template_uuid.startswith("starter_plan_"))).all()) == 16  # type: ignore[union-attr]
