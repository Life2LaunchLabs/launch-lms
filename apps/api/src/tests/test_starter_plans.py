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


def test_pn73_each_is_two_stages_opening_with_welcome_then_the_profiler_and_ending_on_its_last_real_step():
    for plan in starter_plans.plans():
        assert len(plan["document"]["stages"]) == 2, plan["letter"]
        steps = _steps(plan)
        assert steps[0]["config"] == {"builtin": "welcome"}  # Henry 2026-12-08: the sign-up chat is every starter plan's first step
        assert 4 <= len(steps[1:]) <= 5, plan["letter"]  # five or six, less the dropped What's next
        assert steps[1]["config"] == {"builtin": "pathway_profiler"}
        # Review round 1 (Product lead, 2026-12-09): no What's next step; each ends on its last real step.
        assert all(step["key"] != "whats_next" and step["title"] != "What's next" for step in steps), plan["letter"]
        assert steps[-1]["type"] != "activity" or steps[-1]["config"].get("builtin"), plan["letter"]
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


def _seeded_with_whats_next(db, letter: str) -> GoalTemplate:
    """A starter draft as the first seed left it: What's next last, no drop marker."""
    template = db.exec(select(GoalTemplate).where(GoalTemplate.template_uuid == f"starter_plan_{letter}")).one()
    document = dict(template.document)
    stages = [dict(stage) for stage in document["stages"]]
    stages[-1]["steps"] = [*stages[-1]["steps"], {"key": "whats_next", "type": "activity", "title": "What's next", "description": "", "config": {}}]
    templates._store(db, template, templates._validated(db, template, {**document, "stages": stages}))
    template.draft = {key: value for key, value in template.draft.items() if key != starter_plans.WHATS_NEXT_DROPPED}
    db.add(template)
    db.commit()
    return template


def _keys(template: GoalTemplate) -> list[str]:
    return [step["key"] for stage in template.document["stages"] for step in stage["steps"]]


def test_pn73_startup_takes_whats_next_out_of_unpublished_drafts_seeded_with_it_once():
    with _session() as db:
        starter_plans.sync_starter_plans(db)
        template = _seeded_with_whats_next(db, "a")
        placeholder = next(step["config"]["activity_uuid"] for stage in template.document["stages"] for step in stage["steps"] if step["key"] == "whats_next")
        starter_plans.sync_starter_plans(db)
        db.refresh(template)
        assert "whats_next" not in _keys(template)
        assert _keys(template)[-1] == "save_two"
        assert db.exec(select(LearningActivity).where(LearningActivity.activity_uuid == placeholder)).first() is None
        # Once: an admin who adds a step called What's next back keeps it.
        _seeded_with_whats_next(db, "a")
        template.draft = {**template.draft, starter_plans.WHATS_NEXT_DROPPED: True}
        db.add(template)
        db.commit()
        starter_plans.sync_starter_plans(db)
        db.refresh(template)
        assert _keys(template)[-1] == "whats_next"


def _published_with_whats_next(db, letter: str) -> GoalTemplate:
    """A starter plan the Product lead published while it still had What's next (unstable, 2026-12-08)."""
    template = _seeded_with_whats_next(db, letter)
    templates.publish_draft(db, template, None, "Starter plan")
    db.commit()
    db.refresh(template)
    return template


def _live_keys(db, template: GoalTemplate) -> list[str]:
    live = templates.published_version(db, template)
    return [step["key"] for stage in live.document["stages"] for step in stage["steps"]]


def test_pn73_a_published_starter_plan_nobody_has_gets_one_new_version_without_whats_next():
    with _session() as db:
        starter_plans.sync_starter_plans(db)
        template = _published_with_whats_next(db, "a")
        first = templates.published_version(db, template)
        starter_plans.sync_starter_plans(db)
        db.refresh(template)
        live = templates.published_version(db, template)
        assert live.id != first.id and live.note == starter_plans.WHATS_NEXT_NOTE
        assert "whats_next" not in _live_keys(db, template) and "whats_next" not in _keys(template)
        assert _live_keys(db, template)[-1] == "save_two"
        assert template.draft is None
        # Once: a later sync publishes nothing more.
        starter_plans.sync_starter_plans(db)
        db.refresh(template)
        assert templates.published_version(db, template).id == live.id


def test_pn77_startup_never_changes_a_published_starter_plan_a_learner_has_or_an_admin_is_editing():
    from src.db.goals import Goal

    with _session() as db:
        starter_plans.sync_starter_plans(db)
        taken = _published_with_whats_next(db, "b")
        db.add(Goal(goal_uuid="goal_b", owner_user_id=1, template_id=taken.id, title="Plan B"))
        editing = _published_with_whats_next(db, "c")
        editing.draft = {"semver": "1.1.0", "note": "An admin's edit"}
        db.add(editing)
        db.commit()
        before = {t.id: templates.published_version(db, t).id for t in (taken, editing)}
        starter_plans.sync_starter_plans(db)
        for template in (taken, editing):
            db.refresh(template)
            assert templates.published_version(db, template).id == before[template.id]
            assert _live_keys(db, template)[-1] == "whats_next"
