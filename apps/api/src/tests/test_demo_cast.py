"""C-11 (DEV-378): one cast of demo learners for demo sessions, the sandbox, user tests and Coach tests.

Tests are named after the rules they prove. The safety rules: only platform admins see the cast, and a
persona or a Coach test can only ever start from a demo user, never a real account.
"""

import asyncio
from uuid import uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from src.core.events.database import get_db_session
from src.db.coach import CoachRubricLine, CoachTestLearner, CoachTestWrite
from src.db.demo import DemoConfiguration, DemoMember
from src.db.goals import Goal, GoalOwnership, GoalStatus
from src.db.portfolio import Portfolio
from src.db.user_organizations import UserOrganization
from src.db.user_tests import TestPersona
from src.db.users import PublicUser, User
from src.security.rbac.constants import ADMIN_ROLE_ID, USER_ROLE_ID
from src.services.coach import scenarios
from src.services.demo import cast as demo_cast
from src.services.user_tests import cohorts, personas, replays
from src.tests.test_user_tests_mcp import _call, _ctx
from src.tests.test_user_tests_stories import db  # noqa: F401  (fixture)


def _cast_member(db: Session, user_id: int, first: str, handle: str, headline: str = "", goal: str = "", position: int = 0) -> User:  # noqa: F811
    user = User(id=user_id, username=handle, first_name=first, last_name="Demo", email=f"{handle}@demo.example.com", user_uuid=f"user_{uuid4()}",
                signup_method="demo", creation_date="", update_date="")
    db.add(user)
    db.add(UserOrganization(user_id=user_id, org_id=1, role_id=USER_ROLE_ID, creation_date="", update_date=""))
    db.add(DemoMember(user_id=user_id, handle=handle, role_line=f"{first}'s role", description=f"About {first}", pilotable=True, position=position))
    if headline:
        db.add(Portfolio(portfolio_uuid=f"portfolio_{user_id}", user_id=user_id, headline=headline, short_bio=f"{first} likes building things."))
    if goal:
        db.add(Goal(goal_uuid=f"goal_{uuid4()}", org_id=1, owner_user_id=user_id, subject_user_id=user_id, ownership=GoalOwnership.PERSONAL,
                    title=goal, description="To get hired", status=GoalStatus.ACTIVE, creation_date="", update_date=""))
    db.commit()
    return user


RUBRIC = CoachRubricLine(kind="must", text="Asks what kind of internship")


@pytest.fixture
def cast_db(db):  # noqa: F811
    db.add(DemoConfiguration())
    admin = db.get(User, 1)
    admin.is_superadmin = True
    db.add(admin)
    _cast_member(db, 20, "Maya", "maya", headline="Ninth grader who loves robots", goal="Get a summer internship", position=1)
    _cast_member(db, 21, "Leo", "leo", position=2)
    return db


def _client(db: Session, user: PublicUser) -> TestClient:  # noqa: F811
    from src.routers import coach_admin
    from src.security.superadmin import _get_current_user_lazy

    app = FastAPI()
    app.include_router(coach_admin.router, prefix="/superadmin/coach")
    app.dependency_overrides[get_db_session] = lambda: db
    app.dependency_overrides[_get_current_user_lazy] = lambda: user
    return TestClient(app)


def _person(user_id: int, superadmin: bool) -> PublicUser:
    return PublicUser(id=user_id, user_uuid=f"user_{user_id}", username="u", email=f"u{user_id}@example.com", first_name="U", last_name="A", is_superadmin=superadmin)


def test_C11_the_cast_is_the_demo_users_with_what_coach_knows_about_each(cast_db):
    people = demo_cast.cast(cast_db)
    assert [person["handle"] for person in people] == ["maya", "leo"]
    maya = people[0]
    assert maya["knows"]["who"]["headline"] == "Ninth grader who loves robots"
    assert maya["goal_count"] == 1 and maya["knows_chars"] > 0
    assert people[1]["knows"] == {} and people[1]["goal_count"] == 0


def test_C11_the_persona_tools_and_the_coach_page_list_the_same_people(cast_db):
    from_tools = _call(cast_db, "list_demo_cast", {})["structuredContent"]["cast"]
    with _client(cast_db, _person(1, True)) as client:
        from_coach = client.get("/superadmin/coach/cast").json()["cast"]
    assert [person["handle"] for person in from_tools] == [person["handle"] for person in from_coach] == ["maya", "leo"]


def test_C11_only_platform_admins_see_the_cast(cast_db):
    cast_db.add(UserOrganization(user_id=30, org_id=1, role_id=ADMIN_ROLE_ID, creation_date="", update_date=""))
    cast_db.commit()
    for user in (_person(30, False), _person(31, False)):
        with _client(cast_db, user) as client:
            assert client.get("/superadmin/coach/cast").status_code == 403
    refused = _call(cast_db, "list_demo_cast", {}, ctx=_ctx(user_id=30, superadmin=False))
    assert refused.get("isError")


def test_C11_a_brand_new_learner_joins_a_site_with_a_cast_once(cast_db):
    assert demo_cast.ensure_new_learner(cast_db) is True
    assert demo_cast.ensure_new_learner(cast_db) is False
    new = next(person for person in demo_cast.cast(cast_db) if person["handle"] == demo_cast.NEW_LEARNER)
    assert new["new_learner"] and new["knows"] == {} and new["goal_count"] == 0
    user = cast_db.get(User, new["user_id"])
    assert user.details["onboarding"]["started_at"] and user.email.endswith("@demo.example.com")


def test_C11_a_site_without_a_cast_gets_no_new_learner(db):  # noqa: F811
    assert demo_cast.ensure_new_learner(db) is False
    assert db.exec(select(DemoMember)).all() == []


def _cohort(db) -> str:  # noqa: F811
    return cohorts.create_cohort(db, 1, cohorts.CreateCohort(name="Coach check"))["cohort_uuid"]


def test_C11_a_persona_from_the_cast_starts_as_that_person_with_its_own_login(cast_db):
    uuid = _cohort(cast_db)
    made = _call(cast_db, "add_test_personas", {"cohort_uuid": uuid, "personas": [{"cast": "maya"}]})
    assert not made.get("isError"), made
    row = made["structuredContent"]["personas"][0]
    user = cast_db.get(User, row["user_id"])
    assert (user.first_name, user.details["cast"]) == ("Maya", "maya")
    # Its own sealed login on the test domain, not the demo user's.
    assert user.email.endswith("@" + __import__("src.services.user_tests.settings", fromlist=["x"]).email_domain()) and user.id != 20
    assert cast_db.get(TestPersona, user.id).brief == "Maya's role; About Maya"
    goals = cast_db.exec(select(Goal).where(Goal.subject_user_id == user.id)).all()
    assert [goal.title for goal in goals] == ["Get a summer internship"]
    # The demo user keeps their own goal.
    assert cast_db.exec(select(Goal).where(Goal.subject_user_id == 20)).one().title == "Get a summer internship"


def test_C11_a_persona_can_only_start_from_the_cast_never_a_real_account(cast_db):
    uuid = _cohort(cast_db)
    for handle in ("admin", "user_1", "nobody"):
        refused = _call(cast_db, "add_test_personas", {"cohort_uuid": uuid, "personas": [{"cast": handle}]})
        assert refused.get("isError"), handle
    assert cast_db.exec(select(TestPersona)).all() == []


def test_C11_a_persona_from_the_cast_starts_with_an_account(cast_db):
    uuid = _cohort(cast_db)
    with pytest.raises(Exception) as refused:
        asyncio.run(personas.create_personas(cast_db, uuid, personas.CreatePersonas(personas=[personas.CreatePersona(cast="maya", start_state="new_signup")])))
    assert getattr(refused.value, "status_code", None) == 422


def test_C11_a_persona_still_needs_a_name_without_the_cast(cast_db):
    uuid = _cohort(cast_db)
    with pytest.raises(Exception) as refused:
        asyncio.run(personas.create_personas(cast_db, uuid, personas.CreatePersonas(personas=[personas.CreatePersona()])))
    assert getattr(refused.value, "status_code", None) == 422


def test_C11_a_replayed_run_starts_its_personas_from_the_same_cast_member(cast_db):
    uuid = _cohort(cast_db)
    asyncio.run(personas.create_personas(cast_db, uuid, personas.CreatePersonas(personas=[personas.CreatePersona(cast="maya")])))
    asyncio.run(replays.replay(cast_db, uuid, 1))
    copies = [user for user in cast_db.exec(select(User)).all() if (user.details or {}).get("cast") == "maya"]
    assert len(copies) == 2


def test_C11_a_coach_test_with_a_cast_learner_runs_on_their_profile_as_it_stands(cast_db):
    write = CoachTestWrite(title="Internship", moment="learner_message", learner=CoachTestLearner(cast="maya"), message="Where do I start?", rubric=[RUBRIC])
    saved = scenarios.save_test(cast_db, _person(1, True), write)
    assert saved["learner"]["cast"] == "maya"
    test = scenarios._with_cast(cast_db, saved)
    assert test["learner"]["headline"] == "Ninth grader who loves robots"
    assert [goal["title"] for goal in test["learner"]["goals"]] == ["Get a summer internship"]
    # Edit the cast member: the next run reads the new profile.
    portfolio = cast_db.exec(select(Portfolio).where(Portfolio.user_id == 20)).one()
    portfolio.headline = "Tenth grader building a drone"
    cast_db.add(portfolio)
    cast_db.commit()
    assert scenarios._with_cast(cast_db, saved)["learner"]["headline"] == "Tenth grader building a drone"


def test_C11_a_coach_test_can_only_pick_someone_in_the_cast(cast_db):
    write = CoachTestWrite(title="Real person", moment="learner_message", learner=CoachTestLearner(cast="admin"), message="Hi", rubric=[RUBRIC])
    with pytest.raises(Exception) as refused:
        scenarios.save_test(cast_db, _person(1, True), write)
    assert getattr(refused.value, "status_code", None) == 422
