import pytest
from fastapi import HTTPException

from src.db.resources import Resource
from src.services.goals import entries, goals
from src.services.goals.types.resources import StepResourceVisit
from src.tests.test_goals import ADMIN, LEARNER, OTHER, _issue, _published, _session, _step, _user


def _resource_session():
    db = _session()
    Resource.__table__.create(db.get_bind())
    db.add_all([
        Resource(id=1, org_id=1, resource_uuid="resource_1", title="Trade school guide", resource_type="article", description="What trade school costs",
                 external_url="https://example.com/guide", creation_date="1", update_date="1"),
        Resource(id=2, org_id=1, resource_uuid="resource_2", title="Paying for college", resource_type="video",
                 external_url="https://example.com/video", creation_date="1", update_date="1"),
    ])
    db.commit()
    return db


PICKS = [{"resource_uuid": "resource_1", "title": "Trade school guide"}, {"resource_uuid": "resource_2", "title": "Paying for college"}]


def _goal(db, **step):
    return _issue(db, _published(db, {"type": "resources", "title": "Check these out", "config": {"resources": PICKS}, **step}))


def _visit(db, user, goal, resource_uuid, **payload):
    view = goals.get_goal(db, _user(user), goal.goal_uuid)
    view = entries.visit_resource(db, _user(user), goal.goal_uuid, _step(view, "Check these out")["step_uuid"], resource_uuid, StepResourceVisit(**payload))
    return _step(view, "Check these out")


def test_only_the_learner_records_opens_and_only_for_the_steps_resources():
    with _resource_session() as db:
        goal = _goal(db)
        with pytest.raises(HTTPException) as error:
            _visit(db, ADMIN, goal, "resource_1", opened=True)
        assert error.value.status_code == 403
        with pytest.raises(HTTPException) as error:
            _visit(db, OTHER, goal, "resource_1", opened=True)
        assert error.value.status_code == 404
        with pytest.raises(HTTPException) as error:
            _visit(db, LEARNER, goal, "resource_9", opened=True)
        assert error.value.status_code == 404
        assert _step(goals.get_goal(db, _user(LEARNER), goal.goal_uuid), "Check these out")["entries"] == []
