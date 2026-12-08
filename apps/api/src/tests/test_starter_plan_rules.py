"""Starter plans as learners get them (PL-1, DEV-290): PN-72 and PN-74, with the PN-75 targets.

A starter plan is issued as Getting started does it: from a published template in the platform (owner)
organization, owned by the learner, source "template".
"""

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from sqlmodel import SQLModel, select

from src.core.events.database import get_db_session
from src.db.goals import GoalSource, GoalStep, StepProgress, StepStatusChange
from src.db.life_plans import LifePlan
from src.db.recommendations import PhaseResourceList
from src.db.resources import UserResourceChannel, UserSavedResource, UserSavedResourceChannel
from src.routers import goals as goals_router
from src.security.auth import get_current_user
from src.services.goals import goals, issue, phase_steps, templates
from src.services.life_plans import plans as life_plans
from src.tests.test_goals import LEARNER, NOW, _published, _session as _goal_session, _step, _user

PHASE_STEPS = (
    {"type": "complete", "title": "Make a budget for this phase", "config": {"kind": "phase", "target": "budget"}},
    {"type": "complete", "title": "Add your next phase", "config": {"kind": "phase", "target": "next_phase"}},
    {"type": "complete", "title": "Save two things to learn more", "config": {"kind": "phase", "target": "resources", "count": 2}},
)


def _session():
    db = _goal_session()
    tables = [LifePlan, PhaseResourceList, UserResourceChannel, UserSavedResource, UserSavedResourceChannel]
    SQLModel.metadata.create_all(db.get_bind(), tables=[model.__table__ for model in tables])
    return db


def _starter_goal(db, *steps: dict):
    """A starter plan issued to the learner as onboarding issues one (PN-70)."""
    template = _published(db, *(steps or PHASE_STEPS))
    goal = issue.issue_goal(db, template, templates.published_version(db, template), subject_user_id=LEARNER, owner_user_id=LEARNER,
                            org_id=1, source=GoalSource.TEMPLATE, actor_user_id=LEARNER)
    db.commit()
    return goal


def _save_plan(db, *phases: dict) -> None:
    document = life_plans.LifePlanDocument(start="2026-09", phases=[life_plans.Phase(**phase) for phase in phases])
    plan = db.exec(select(LifePlan).where(LifePlan.user_id == LEARNER)).first()
    life_plans.save_plan(db, _user(LEARNER), life_plans.SavePlan(document=document, revision=plan.revision if plan else None))


def _status(db, goal, title: str) -> str:
    view = goals.get_goal(db, _user(LEARNER), goal.goal_uuid)
    return _step(view, title)["status"]


def _api(db, user_id: int) -> TestClient:
    app = FastAPI()
    app.include_router(goals_router.router, prefix="/goals")
    app.dependency_overrides[get_db_session] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: _user(user_id)
    return TestClient(app)


# PN-72 --------------------------------------------------------------------------------------

def test_pn72_a_learner_cannot_add_edit_or_remove_steps_on_a_starter_plan():
    with _session() as db:
        goal = _starter_goal(db, {"type": "step", "title": "Look at careers that match", "config": {"parts": []}})
        step = db.exec(select(GoalStep).where(GoalStep.goal_id == goal.id)).one()
        api = _api(db, LEARNER)
        added = api.post(f"/goals/{goal.goal_uuid}/steps", json={"type": "step", "title": "My own step", "config": {"parts": []}})
        edited = api.patch(f"/goals/{goal.goal_uuid}/steps/{step.step_uuid}", json={"title": "Renamed"})
        removed = api.delete(f"/goals/{goal.goal_uuid}/steps/{step.step_uuid}")
        assert added.status_code == edited.status_code == removed.status_code == 403
        db.refresh(step)
        assert step.title == "Look at careers that match"
        assert len(db.exec(select(GoalStep).where(GoalStep.goal_id == goal.id)).all()) == 1
        # It still reads as theirs: they own it and can work its steps.
        view = api.get(f"/goals/{goal.goal_uuid}").json()
        assert view["owner"]["id"] == LEARNER and "edit_structure" not in view["capabilities"]


# PN-74, PN-75 -------------------------------------------------------------------------------

def test_pn74_a_finish_elsewhere_step_completes_only_when_the_app_sees_it_done():
    with _session() as db:
        goal = _starter_goal(db)
        budget = "Make a budget for this phase"
        # Coming back to the goal, with or without a life plan, finishes nothing.
        assert _status(db, goal, budget) != "completed"
        _save_plan(db, {"id": "p1", "title": "Senior year", "goals": [goal.goal_uuid]})
        for _ in range(2):
            assert _status(db, goal, budget) != "completed"
        # The learner can't mark it done themselves.
        step = _step(goals.get_goal(db, _user(LEARNER), goal.goal_uuid), budget)
        with pytest.raises(HTTPException):
            goals.change_status(db, _user(LEARNER), goal.goal_uuid, step["step_uuid"], StepStatusChange(status="completed"))
        # Setting up the phase's budget finishes it, the moment the plan is saved.
        _save_plan(db, {"id": "p1", "title": "Senior year", "goals": [goal.goal_uuid],
                        "lines": [{"id": "l1", "cat": "food", "title": "Food", "side": "out"}]})
        done = db.exec(select(StepProgress).where(StepProgress.step_id == db.exec(select(GoalStep).where(GoalStep.goal_id == goal.id, GoalStep.title == budget)).one().id)).one()
        assert done.status == "completed"


def test_pn75_tr19_next_phase_counts_any_phase_after_this_one_but_not_a_skip():
    with _session() as db:
        goal = _starter_goal(db)
        title = "Add your next phase"
        _save_plan(db, {"id": "p1", "title": "Senior year", "goals": [goal.goal_uuid]},
                   {"id": "p2", "title": "Skip", "after": ["p1"], "pass": True})
        assert _status(db, goal, title) != "completed"
        # TR-19: a phase from an older plan marked as an idea is just a phase now.
        _save_plan(db, {"id": "p1", "title": "Senior year", "goals": [goal.goal_uuid]},
                   {"id": "p2", "title": "Maybe a gap year", "after": ["p1"], "idea": True})
        assert _status(db, goal, title) == "completed"
        _save_plan(db, {"id": "p1", "title": "Senior year", "goals": [goal.goal_uuid]},
                   {"id": "p2", "title": "Community college", "after": ["p1"]})
        assert _status(db, goal, title) == "completed"


def test_pn75_resources_count_what_is_saved_to_this_phase_and_show_progress():
    with _session() as db:
        goal = _starter_goal(db)
        title = "Save two things to learn more"
        # A goal in no phase follows the current one.
        _save_plan(db, {"id": "p1", "title": "Senior year", "starts": "2026-01"})
        db.add(UserResourceChannel(id=1, user_id=LEARNER, org_id=1, user_channel_uuid="userchannel_1", name="Senior year", creation_date=NOW, update_date=NOW))
        db.add(PhaseResourceList(user_id=LEARNER, phase_id="p1", user_channel_id=1, creation_date=NOW))
        for resource_id in (1, 2):
            db.add(UserSavedResource(id=resource_id, user_id=LEARNER, resource_id=resource_id, creation_date=NOW, update_date=NOW))
        db.add(UserSavedResourceChannel(saved_resource_id=1, user_channel_id=1, creation_date=NOW))
        db.commit()
        step = _step(goals.get_goal(db, _user(LEARNER), goal.goal_uuid), title)
        assert step["status"] != "completed"
        assert step["reference"] == {"target": "resources", "phase_id": "p1", "phase_title": "Senior year", "needed": 2, "have": 1}
        db.add(UserSavedResourceChannel(saved_resource_id=2, user_channel_id=1, creation_date=NOW))
        db.commit()
        phase_steps.check_learner(db, LEARNER)
        assert _status(db, goal, title) == "completed"
