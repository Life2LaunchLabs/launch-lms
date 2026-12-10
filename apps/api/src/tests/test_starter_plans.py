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


def _published_without_welcome(db, letter: str) -> GoalTemplate:
    """A starter plan published with What's next and before Welcome went first (unstable, 2026-12-08)."""
    template = _seeded_with_whats_next(db, letter)
    document = dict(template.document)
    stages = [dict(stage) for stage in document["stages"]]
    stages[0]["steps"] = [step for step in stages[0]["steps"] if (step.get("config") or {}).get("builtin") != "welcome"]
    templates._store(db, template, templates._validated(db, template, {**document, "stages": stages}))
    templates.publish_draft(db, template, None, "Starter plan")
    db.commit()
    db.refresh(template)
    return template


def test_pn73_a_starter_plan_published_before_welcome_gets_one_version_with_welcome_first_and_no_whats_next():
    with _session() as db:
        starter_plans.sync_starter_plans(db)
        template = _published_without_welcome(db, "f")
        assert _live_keys(db, template)[0] == "pathway"
        starter_plans.sync_starter_plans(db)
        db.refresh(template)
        live = templates.published_version(db, template)
        assert starter_plans.WELCOME_NOTE in live.note and starter_plans.WHATS_NEXT_NOTE in live.note
        assert _live_keys(db, template)[:2] == ["welcome", "pathway"] and "whats_next" not in _live_keys(db, template)
        # Once: an admin who takes Welcome out and publishes keeps it out.
        document = dict(template.document)
        stages = [dict(stage) for stage in document["stages"]]
        stages[0]["steps"] = stages[0]["steps"][1:]
        templates._store(db, template, templates._validated(db, template, {**document, "stages": stages}))
        mine = templates.publish_draft(db, template, None, "No Welcome")
        db.commit()
        starter_plans.sync_starter_plans(db)
        db.refresh(template)
        assert templates.published_version(db, template).id == mine.id


def test_pn73_a_plan_republished_without_whats_next_but_still_without_welcome_gets_welcome_once_more():
    """UT-77: 13 plans got version 2 without What's next (PR 713) and still had no Welcome."""
    with _session() as db:
        starter_plans.sync_starter_plans(db)
        template = _published_without_welcome(db, "a")
        document = starter_plans._without_whats_next(template.document)
        templates._store(db, template, templates._validated(db, template, document))
        templates.publish_draft(db, template, None, starter_plans.WHATS_NEXT_NOTE)
        db.commit()
        starter_plans.sync_starter_plans(db)
        db.refresh(template)
        live = templates.published_version(db, template)
        assert live.note == starter_plans.WELCOME_NOTE and live.number == 3
        assert _live_keys(db, template)[0] == "welcome" and "whats_next" not in _live_keys(db, template)


def test_pn73_a_draft_opened_but_left_as_the_live_version_does_not_stop_the_new_version():
    """UT-77, plans c, g and i: a draft was open on each, holding nothing but the live version."""
    with _session() as db:
        starter_plans.sync_starter_plans(db)
        template = _published_with_whats_next(db, "c")
        template.draft = {"semver": "1.1.0", "note": "", "started_by_user_id": 1}
        db.add(template)
        db.commit()
        starter_plans.sync_starter_plans(db)
        db.refresh(template)
        assert templates.published_version(db, template).note == starter_plans.WHATS_NEXT_NOTE
        assert "whats_next" not in _live_keys(db, template) and template.draft is None


def test_pn77_learners_who_already_have_a_starter_plan_keep_their_version():
    from src.db.goals import Goal

    with _session() as db:
        starter_plans.sync_starter_plans(db)
        template = _published_with_whats_next(db, "i")
        first = templates.published_version(db, template)
        db.add(Goal(goal_uuid="goal_cal", owner_user_id=1, template_id=template.id, version_id=first.id, title="Get a job"))
        db.commit()
        starter_plans.sync_starter_plans(db)
        db.refresh(template)
        assert "whats_next" not in _live_keys(db, template)  # New learners get the new version...
        goal = db.exec(select(Goal).where(Goal.goal_uuid == "goal_cal")).one()
        assert goal.version_id == first.id  # ...and Cal keeps the one they got.


def test_pn77_startup_never_changes_a_published_starter_plan_an_admin_has_edited_or_assigned():
    from src.db.goals import GoalAssignment

    with _session() as db:
        starter_plans.sync_starter_plans(db)
        editing = _published_with_whats_next(db, "b")
        document = dict(editing.document)
        stages = [dict(stage) for stage in document["stages"]]
        stages[0]["steps"] = [{**stages[0]["steps"][-1], "title": "An admin's own title"}, *stages[0]["steps"][:-1]]
        templates._store(db, editing, templates._validated(db, editing, {**document, "stages": stages}))
        editing.draft = {"semver": "1.1.0", "note": "An admin's edit"}
        db.add(editing)
        assigned = _published_with_whats_next(db, "d")
        db.add(GoalAssignment(assignment_uuid="assignment_d", template_id=assigned.id, org_id=1, version_id=templates.published_version(db, assigned).id, user_id=1))
        db.commit()
        before = {t.id: templates.published_version(db, t).id for t in (editing, assigned)}
        starter_plans.sync_starter_plans(db)
        for template in (editing, assigned):
            db.refresh(template)
            assert templates.published_version(db, template).id == before[template.id]
            assert _live_keys(db, template)[-1] == "whats_next"
