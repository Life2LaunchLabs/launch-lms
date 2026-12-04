import pytest
from fastapi import HTTPException

from src.db.goals import GoalCreate, StepCreate, StepEntryCreate
from src.db.resources import Resource
from src.services.goals import entries, goals, structure
from src.services.goals.coach_tools import attach_catalog_resources, step_config
from src.tests.test_goals import LEARNER, _session, _user


def _explore_session():
    db = _session()
    Resource.__table__.create(db.get_bind())
    db.add(Resource(id=1, org_id=1, resource_uuid="resource_1", title="Trade school guide", resource_type="article",
                    external_url="https://example.com/guide", cover_image_url="https://example.com/guide.png", creation_date="1", update_date="1"))
    db.commit()
    return db


def _steps(view: dict) -> list[dict]:
    return [step for stage in view["stages"] for step in stage["steps"]] + view["unstaged_steps"]


def _explore(db, config: dict | None = None) -> tuple[dict, dict]:
    view = goals.create_personal_goal(db, _user(LEARNER), GoalCreate(title="After school"))
    view = structure.add_step(db, _user(LEARNER), view["goal_uuid"], StepCreate(type="explore", title="What do trade schools cost?", config=config or {"question": "What do they cost?"}))
    return view, _steps(view)[0]


def _add(db, view: dict, step: dict, **entry) -> dict:
    view = entries.add_entry(db, _user(LEARNER), view["goal_uuid"], step["step_uuid"], StepEntryCreate(**entry))
    return next(item for item in _steps(view) if item["step_uuid"] == step["step_uuid"])


def test_empty_evidence_is_refused():
    with _explore_session() as db:
        view, step = _explore(db)
        for entry in ({"kind": "note"}, {"kind": "link"}, {"kind": "resource"}, {"kind": "resource", "resource_uuid": "missing"}, {"kind": "log", "title": "x"}):
            with pytest.raises(HTTPException) as error:
                _add(db, view, step, **entry)
            assert error.value.status_code == 422


def test_coach_writes_the_question_and_its_resource_becomes_a_suggestion():
    assert step_config("explore", "Trade schools", {"prompt": "What do they cost?"}) == {"question": "What do they cost?", "suggestions": [], "ratings": False}
    operation = {"type": "add_goal_steps", "steps": [{"type": "explore", "title": "Costs", "config": {"question": "What do they cost?"}, "resource_uuid": "resource_1"}]}
    shown = [{"resource_uuid": "resource_1", "title": "Trade school guide", "external_url": "https://example.com/guide"}]
    step = attach_catalog_resources([operation], shown)[0]["steps"][0]
    assert step["config"]["suggestions"] == [{"resource_uuid": "resource_1", "title": "Trade school guide"}] and step["materials"] == []
