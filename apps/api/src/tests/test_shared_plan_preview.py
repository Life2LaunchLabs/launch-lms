"""PN-07: a plan someone shares with the learner can be read in full, with who shared it, before they accept.
It becomes one of their goals only when they accept, and declining leaves nothing behind."""

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlmodel import select

from src.core.events.database import get_db_session
from src.db.goal_sharing import PlanInvitationCreate
from src.db.goals import Goal, GoalStatus
from src.routers import goal_sharing as sharing_router
from src.security.auth import get_current_user
from src.services.goals import goals, issue, sharing, templates
from src.tests.test_goal_sharing import LEARNER_EMAIL, _session
from src.tests.test_goals import ADMIN, LEARNER, OTHER, _published, _user

STEPS = (
    {"type": "step", "title": "Pick 8 to 12 pieces", "config": {"parts": [{"key": "f", "kind": "file", "label": "Your pieces", "min": 8}]}},
    {"type": "step", "title": "Look back through a year of work", "config": {"parts": []}},
    {"type": "write", "title": "Write a line about each one"},
)


def _api(db, user_id: int) -> TestClient:
    app = FastAPI()
    app.include_router(sharing_router.router, prefix="/goals")
    app.dependency_overrides[get_db_session] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: _user(user_id)
    return TestClient(app)


def _shared(db) -> tuple[Goal, str]:
    """A plan staff set up with no learner yet, shared with the learner by invitation."""
    template = _published(db, *STEPS)
    goal = issue.issue_goal(db, template, templates.published_version(db, template), subject_user_id=None, owner_user_id=ADMIN, org_id=1, actor_user_id=ADMIN)
    db.commit()
    invitation = sharing.create_invitation(db, _user(ADMIN), goal.goal_uuid, PlanInvitationCreate(email=LEARNER_EMAIL, role_key="subject", kind="subject"))
    return goal, invitation["invitation_uuid"]


def _handed(db) -> Goal:
    """A goal an organization handed the learner, waiting for their answer."""
    template = _published(db, *STEPS)
    goal = issue.issue_goal(db, template, templates.published_version(db, template), subject_user_id=LEARNER, owner_user_id=ADMIN, status=GoalStatus.PENDING)
    db.commit()
    return goal


def _mine(db) -> list[str]:
    return [row["goal_uuid"] for row in goals.list_my_goals(db, _user(LEARNER)) if row.get("status") != "pending"]


def test_pn07_the_learner_reads_a_shared_plan_in_full_with_who_shared_it():
    with _session() as db:
        goal, invitation = _shared(db)
        response = _api(db, LEARNER).get(f"/goals/invitations/{invitation}/preview")
        assert response.status_code == 200
        preview = response.json()
        assert preview["shared_by"]["name"] and "email" not in preview["shared_by"]
        assert preview["step_count"] == 3
        steps = [step for stage in preview["stages"] for step in stage["steps"]]
        assert [step["title"] for step in steps] == [step["title"] for step in STEPS]
        assert steps[0]["takes"] == [{"kind": "file", "label": "Your pieces"}] and steps[1]["takes"] == [] and [part["kind"] for part in steps[2]["takes"]] == ["text"]
        assert goal.goal_uuid not in _mine(db)


def test_pn07_nobody_else_can_read_a_plan_shared_with_the_learner():
    with _session() as db:
        _, invitation = _shared(db)
        assert _api(db, OTHER).get(f"/goals/invitations/{invitation}/preview").status_code == 404
        handed = _handed(db)
        assert _api(db, OTHER).get(f"/goals/org-invitations/{handed.goal_uuid}/preview").status_code == 404


def test_pn07_it_becomes_their_goal_only_when_they_accept():
    with _session() as db:
        goal, invitation = _shared(db)
        assert goal.goal_uuid not in _mine(db)
        sharing.respond_to_invitation(db, _user(LEARNER), invitation, True)
        assert goal.goal_uuid in _mine(db)
        assert _api(db, LEARNER).get(f"/goals/invitations/{invitation}/preview").status_code == 404


def test_pn07_declining_leaves_nothing_behind():
    with _session() as db:
        goal, invitation = _shared(db)
        sharing.respond_to_invitation(db, _user(LEARNER), invitation, False)
        assert goal.goal_uuid not in _mine(db) and db.get(Goal, goal.id).subject_user_id is None
        handed = _handed(db)
        assert _api(db, LEARNER).get(f"/goals/org-invitations/{handed.goal_uuid}/preview").json()["step_count"] == 3
        goals.respond(db, _user(LEARNER), handed.goal_uuid, False)
        assert handed.goal_uuid not in [row["goal_uuid"] for row in goals.list_my_goals(db, _user(LEARNER))]
        assert db.exec(select(Goal).where(Goal.subject_user_id == LEARNER, Goal.status != GoalStatus.ARCHIVED)).all() == []
