"""PL-5 (DEV-294): learners' own steps on their own goals.

Tests are named after the rules they prove. PN-20 is a safety rule: a learner changes only the
steps they made, on goals of their own. Its API tests try it as the wrong person: someone else on
the learner's goal, the learner on a step someone else added, the learner on a school's plan, and
a stranger.
"""

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool

from src.core.events.database import get_db_session
from src.db.goals import StageCreate, StepCreate, StepStatus, StepUpdate
from src.routers import goals as goals_router
from src.security.auth import get_current_user
from src.services.goals import goals, structure
import src.tests.test_goals as goal_tests
from src.tests.test_goal_sharing import OTHER_EMAIL, _join, _personal, _session as _sharing_session
from src.tests.test_goals import ADMIN, LEARNER, OTHER, _issue, _published, _user

PHOTO = {"parts": [{"key": "pic", "kind": "photo", "label": "Photos of the painting"}, {"key": "story", "kind": "text", "label": "The story", "required": False}]}


def _session():
    """The sharing tests' database on one connection, so requests the test client runs on its own threads see it."""
    original = goal_tests.create_engine
    goal_tests.create_engine = lambda url, **kwargs: original(url, poolclass=StaticPool, **kwargs)
    try:
        return _sharing_session()
    finally:
        goal_tests.create_engine = original


def _api(db, user_id: int) -> TestClient:
    app = FastAPI()
    app.include_router(goals_router.router, prefix="/goals")
    app.dependency_overrides[get_db_session] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: _user(user_id)
    return TestClient(app)


def _steps(view: dict) -> list[dict]:
    return [*(step for stage in view["stages"] for step in stage["steps"]), *view["unstaged_steps"]]


def _by_title(view: dict, title: str) -> dict:
    return next(step for step in _steps(view) if step["title"] == title)


def _two_stages(db) -> dict:
    goal = _personal(db, title="Get ready for the senior art show")
    view = structure.add_stage(db, _user(LEARNER), goal["goal_uuid"], StageCreate(title="Pick my piece"))
    return structure.add_stage(db, _user(LEARNER), view["goal_uuid"], StageCreate(title="Get it show-ready"))


# PN-20 ---------------------------------------------------------------------------------

def test_pn20_on_their_own_goal_a_learner_adds_a_step_to_any_stage_and_edits_or_deletes_it():
    with _session() as db:
        view = _two_stages(db)
        uuid = view["goal_uuid"]
        for stage in view["stages"]:
            view = structure.add_step(db, _user(LEARNER), uuid, StepCreate(type="step", title=f"Do {stage['title']}", stage_uuid=stage["stage_uuid"], config=PHOTO))
        assert [[step["title"] for step in stage["steps"]] for stage in view["stages"]] == [[f"Do {stage['title']}"] for stage in view["stages"]]
        assert len(view["stages"]) == 3
        assert all(step["can_change"] for step in _steps(view))
        step = _by_title(view, "Do Pick my piece")
        view = structure.update_step(db, _user(LEARNER), uuid, step["step_uuid"], StepUpdate(title="Find my capstone painting", config={"parts": []}))
        assert _by_title(view, "Find my capstone painting")["config"]["parts"] == []
        view = structure.delete_step(db, _user(LEARNER), uuid, step["step_uuid"])
        assert "Find my capstone painting" not in [step["title"] for step in _steps(view)] and len(_steps(view)) == 2


def test_pn20_api_the_learner_cannot_change_or_delete_a_step_someone_else_added_to_their_goal():
    with _session() as db:
        view = _two_stages(db)
        uuid = view["goal_uuid"]
        _join(db, uuid, OTHER, OTHER_EMAIL, "plan_admin")
        stage = view["stages"][0]["stage_uuid"]
        view = structure.add_step(db, _user(OTHER), uuid, StepCreate(type="step", title="Ask Ms. Park which pieces stand out", stage_uuid=stage))
        theirs = _by_title(view, "Ask Ms. Park which pieces stand out")
        assert _by_title(goals.get_goal(db, _user(LEARNER), uuid), theirs["title"])["can_change"] is False
        learner = _api(db, LEARNER)
        assert learner.patch(f"/goals/{uuid}/steps/{theirs['step_uuid']}", json={"title": "Changed"}).status_code == 403
        assert learner.delete(f"/goals/{uuid}/steps/{theirs['step_uuid']}").status_code == 403
        # They can still do it, and schedule it.
        assert learner.patch(f"/goals/{uuid}/steps/{theirs['step_uuid']}", json={"due_date": "2027-01-15"}).status_code == 200
        assert learner.put(f"/goals/{uuid}/steps/{theirs['step_uuid']}/status", json={"status": StepStatus.COMPLETED.value}).status_code == 200
        # The person who added it can change it.
        assert _api(db, OTHER).patch(f"/goals/{uuid}/steps/{theirs['step_uuid']}", json={"title": "Ask Ms. Park"}).status_code == 200


def test_pn20_api_someone_else_on_the_goal_cannot_change_or_delete_a_step_the_learner_made():
    with _session() as db:
        view = _two_stages(db)
        uuid = view["goal_uuid"]
        view = structure.add_step(db, _user(LEARNER), uuid, StepCreate(type="step", title="Look through my sketchbooks", stage_uuid=view["stages"][0]["stage_uuid"]))
        mine = _by_title(view, "Look through my sketchbooks")
        _join(db, uuid, OTHER, OTHER_EMAIL, "plan_admin")
        other = _api(db, OTHER)
        assert other.patch(f"/goals/{uuid}/steps/{mine['step_uuid']}", json={"title": "Changed"}).status_code == 403
        assert other.delete(f"/goals/{uuid}/steps/{mine['step_uuid']}").status_code == 403
        assert _by_title(goals.get_goal(db, _user(LEARNER), uuid), "Look through my sketchbooks")["can_change"] is True


def test_pn20_api_a_learner_cannot_add_steps_to_a_schools_plan_or_to_someone_elses_goal():
    with _session() as db:
        school = _issue(db, _published(db, {"type": "step", "title": "Create a resume"}))
        assert _api(db, LEARNER).post(f"/goals/{school.goal_uuid}/steps", json={"type": "step", "title": "Mine"}).status_code == 403
        theirs = _personal(db, user_id=ADMIN, title="Admin's own goal")
        stranger = _api(db, LEARNER)
        assert stranger.post(f"/goals/{theirs['goal_uuid']}/steps", json={"type": "step", "title": "Mine"}).status_code == 404
        view = structure.add_step(db, _user(ADMIN), theirs["goal_uuid"], StepCreate(type="step", title="Theirs"))
        step = _by_title(view, "Theirs")
        assert stranger.delete(f"/goals/{theirs['goal_uuid']}/steps/{step['step_uuid']}").status_code == 404


# PN-11, PN-12, PN-13, PN-22 ------------------------------------------------------------

def test_pn22_a_new_step_asks_for_nothing_and_pn11_is_completed_from_the_path():
    with _session() as db:
        view = _two_stages(db)
        view = structure.add_step(db, _user(LEARNER), view["goal_uuid"], StepCreate(type="step", title="Call the gallery", stage_uuid=view["stages"][0]["stage_uuid"]))
        step = _by_title(view, "Call the gallery")
        assert step["config"]["parts"] == []
        response = _api(db, LEARNER).put(f"/goals/{view['goal_uuid']}/steps/{step['step_uuid']}/status", json={"status": "completed"})
        assert response.status_code == 200
        assert _by_title(response.json(), "Call the gallery")["status"] == "completed"


def test_pn13_api_a_step_with_a_required_part_cannot_be_completed_until_it_is_saved():
    with _session() as db:
        view = _two_stages(db)
        view = structure.add_step(db, _user(LEARNER), view["goal_uuid"], StepCreate(type="step", title="Find my capstone painting", stage_uuid=view["stages"][0]["stage_uuid"], config=PHOTO))
        step = _by_title(view, "Find my capstone painting")
        response = _api(db, LEARNER).put(f"/goals/{view['goal_uuid']}/steps/{step['step_uuid']}/status", json={"status": "completed"})
        assert response.status_code in (409, 422) and "photos of the painting" in response.text.lower()
        # The optional written answer isn't what holds it back.
        assert "story" not in response.text.lower()


def test_pn21_a_new_step_keeps_the_icon_it_was_given_and_the_learner_can_change_it():
    with _session() as db:
        view = _two_stages(db)
        uuid = view["goal_uuid"]
        view = structure.add_step(db, _user(LEARNER), uuid, StepCreate(type="step", title="Volunteer a shift", config={"icon": "briefcase", "parts": []}))
        step = _by_title(view, "Volunteer a shift")
        assert step["config"]["icon"] == "briefcase"
        view = structure.update_step(db, _user(LEARNER), uuid, step["step_uuid"], StepUpdate(config={"icon": "heart", "parts": []}))
        assert _by_title(view, "Volunteer a shift")["config"]["icon"] == "heart"
