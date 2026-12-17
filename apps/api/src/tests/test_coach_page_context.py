"""Coach reads every learner page (CO-13, DEV-376). Tests are named after the rules they prove.

R1 On every learner page Coach gets what the page is, what the learner sees there and what they can do next.
R2 What Coach reads from a page fits in 7,000 characters.
R3 ⚠ Coach only reads what that learner can see on the page: never another learner's goals, resources,
   conversations or badges, whatever path the browser sends.
R4 In the sandbox, every page in the place picker shows "Can read it".
"""

import importlib
import json
from datetime import date
import pkgutil
from unittest.mock import patch

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine

import src.db as db_models
from src.core.events.database import get_db_session
from src.db.badges import BadgeAward
from src.db.conversations import Conversation, ConversationMember
from src.db.goals import Goal, GoalStage, GoalStep, GoalTemplate
from src.db.organizations import Organization
from src.db.resources import Resource, UserSavedResource
from src.db.roles import Role
from src.db.user_organizations import UserOrganization
from src.db.users import PublicUser, User
from src.security.auth import get_current_user
from src.services.coach import page_readers
from src.services.goals.coach_context import MAX_FACTS_CHARS, GoalSurfaceHint, page_context, visible_receipt

for module in pkgutil.walk_packages(db_models.__path__, "src.db."):
    importlib.import_module(module.name)

ORG = 7
MAYA, LEO = 11, 12
MAYA_GOAL, LEO_GOAL = "goal_maya_portfolio", "goal_leo_secret"
LEO_SECRET = "Leo's private apprenticeship"


@pytest.fixture
def db():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        session.add(Organization(id=ORG, org_uuid="org_lincoln", name="Lincoln High", slug="lincoln", email="o@example.org"))
        session.add(Role(id=4, name="Learner", role_uuid="role_4", rights={}))
        for user_id, name in ((MAYA, "maya"), (LEO, "leo")):
            session.add(User(id=user_id, username=name, first_name=name.title(), last_name="", email=f"{name}@example.org", password="x", user_uuid=f"user_{user_id}"))
            session.add(UserOrganization(user_id=user_id, org_id=ORG, role_id=4, creation_date="", update_date=""))
        session.add(Goal(id=1, goal_uuid=MAYA_GOAL, org_id=ORG, owner_user_id=MAYA, subject_user_id=MAYA, title="Senior portfolio", status="active"))
        session.add(Goal(id=2, goal_uuid=LEO_GOAL, org_id=ORG, owner_user_id=LEO, subject_user_id=LEO, ownership="personal", title=LEO_SECRET, status="active"))
        session.add(GoalStage(id=1, stage_uuid="stage_leo", goal_id=2, title="Apply", position=0))
        session.add(GoalStep(id=1, step_uuid="step_leo", goal_id=2, stage_id=1, type="task", title=f"{LEO_SECRET} step", position=0))
        # Maya saved one resource; Leo saved another that's in no channel Maya can see.
        session.add(Resource(id=1, resource_uuid="resource_maya", org_id=ORG, title="Portfolio checklist", external_url="https://example.org/a", resource_type="article"))
        session.add(Resource(id=2, resource_uuid="resource_leo", org_id=ORG, title=f"{LEO_SECRET} guide", external_url="https://example.org/b", resource_type="article"))
        session.add(UserSavedResource(user_id=MAYA, resource_id=1))
        session.add(UserSavedResource(user_id=LEO, resource_id=2))
        session.add(Conversation(id=1, conversation_uuid="conv_maya", title="Maya and Ms. Rivera", org_id=ORG))
        session.add(Conversation(id=2, conversation_uuid="conv_leo", title=f"{LEO_SECRET} chat", org_id=ORG))
        session.add(ConversationMember(conversation_id=1, user_id=MAYA))
        session.add(ConversationMember(conversation_id=2, user_id=LEO))
        session.add(GoalTemplate(id=1, template_uuid="template_leo", org_id=ORG, title=f"{LEO_SECRET} badge"))
        session.add(BadgeAward(award_uuid="award_leo", template_id=1, user_id=LEO, issuing_org_id=ORG, earned_on=date(2026, 12, 1)))
        session.commit()
        yield session


def _read(db, path: str, user_id: int = MAYA, title: str | None = None) -> dict:
    return page_context(db, ORG, user_id, GoalSurfaceHint(surface="unsupported", page_path=path, page_title=title))


@pytest.fixture
def advisor(db, monkeypatch):
    """The chat route as the signed-in learner; the model call is replaced by one that keeps what Coach was given."""
    from src.routers import hub as hub_router
    from src.services.hub_advisor import AdvisorUnavailable

    async def no_resources(*_args, **_kwargs):
        return []

    seen: list[dict] = []

    async def model(*_args, page_context=None, **_kwargs):
        seen.append(page_context)
        raise AdvisorUnavailable("stopped after reading the page")

    monkeypatch.setattr(hub_router, "list_resources", no_resources)
    monkeypatch.setattr(hub_router, "ask_hub_advisor", model)
    app = FastAPI()
    app.include_router(hub_router.router, prefix="/hub")
    app.dependency_overrides[get_db_session] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: PublicUser(id=MAYA, user_uuid=f"user_{MAYA}", username="maya", first_name="Maya", last_name="", email="maya@example.org")
    client = TestClient(app)

    def ask(path: str) -> dict:
        body = {"messages": [{"role": "user", "content": "What should I do here?"}], "surface": {"surface": "unsupported", "page_path": path, "page_title": "Page"}}
        response = client.post(f"/hub/advisor?org_id={ORG}", json=body)
        assert response.status_code == 503, response.text
        return seen[-1]

    return ask


# R1 ------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("path", [
    "/orgs/lincoln", "/orgs/lincoln/plans", "/orgs/lincoln/plans/phase/phase_1", "/orgs/lincoln/discover",
    "/orgs/lincoln/discover/resources/resource_maya", "/orgs/lincoln/resources", "/orgs/lincoln/portfolio",
    "/orgs/lincoln/portfolio/badges", "/orgs/lincoln/connect", "/orgs/lincoln/life", "/orgs/lincoln/epp",
    "/orgs/lincoln/search?q=art", "/orgs/lincoln/organizations", "/orgs/lincoln/coach", "/orgs/lincoln/somewhere/new",
])
def test_co13_r1_every_learner_page_says_what_it_is_and_what_is_next(db, path):
    result = _read(db, path, title="Lincoln | Page")
    fact = result["facts"][0]
    assert result["receipt"]["status"] == "ready"
    assert fact["page"] and fact["path"] == page_readers.learner_path(path) and fact["title"] == "Lincoln | Page"
    assert "can_do" in fact
    assert result["receipt"]["sources"][0]["source_type"] == "page"


def test_co13_r1_a_page_includes_what_the_learner_sees_there(db):
    assert _read(db, "/orgs/lincoln/plans")["facts"][0]["goals"]["goals"][0]["title"] == "Senior portfolio"
    assert _read(db, "/orgs/lincoln/resources")["facts"][0]["saved_resources"] == [{"title": "Portfolio checklist", "type": "article"}]
    assert _read(db, "/orgs/lincoln/discover/resources/resource_maya")["facts"][0]["resource"]["title"] == "Portfolio checklist"
    assert _read(db, "/orgs/lincoln/connect")["facts"][0]["conversations"] == [{"title": "Maya and Ms. Rivera"}]
    assert _read(db, "/orgs/lincoln/plans")["facts"][0]["can_do"]


def _education_plans(db) -> None:
    from src.db.epp_courses import EppCourse
    from src.db.learner_support import LearnerSupport

    db.add(LearnerSupport(support_uuid="support_maya", org_id=ORG, user_id=MAYA, status="active", request_uuid="r1"))
    db.add(LearnerSupport(support_uuid="support_leo", org_id=ORG, user_id=LEO, status="active", request_uuid="r2"))
    db.add(EppCourse(course_uuid="course_maya", org_id=ORG, user_id=MAYA, grade=9, subject="english", title="English 9", credits=1, status="completed"))
    db.add(EppCourse(course_uuid="course_maya_2", org_id=ORG, user_id=MAYA, grade=10, subject="math", title="Geometry", credits=1, status="planned"))
    db.add(EppCourse(course_uuid="course_leo", org_id=ORG, user_id=LEO, grade=11, subject="science", title=f"{LEO_SECRET} lab", credits=1, status="in_progress"))
    db.commit()


def test_co13_r1_my_education_plan_includes_the_learners_courses_and_credits(db):
    """UT-87: My Education Plan sent only its name and two actions."""
    _education_plans(db)
    fact = _read(db, "/orgs/lincoln/epp?org=lincoln", title="My Education Plan")["facts"][0]
    assert [course["title"] for course in fact["courses"]] == ["English 9", "Geometry"]
    assert fact["credits"]["completed"] == 1 and fact["credits"]["planned"] == 1 and fact["credits"]["required"] == 24
    assert any(area["completed"] == 1 for area in fact["areas"])
    assert "Add a course" in fact["can_do"]


MAIN = 1


def _school_plans_asked_from_the_main_org(db) -> None:
    """The learner's chat runs in the main org; the plan lives with the school that supports them (UT-88)."""
    db.add(Organization(id=MAIN, org_uuid="org_main", name="Life2Launch", slug="default", email="m@example.org"))
    db.add(Organization(id=8, org_uuid="org_cedar", name="Cedar High", slug="cedar", email="c@example.org"))
    for user_id in (MAYA, LEO):
        db.add(UserOrganization(user_id=user_id, org_id=MAIN, role_id=4, creation_date="", update_date=""))
    db.add(UserOrganization(user_id=MAYA, org_id=8, role_id=4, creation_date="", update_date=""))
    _education_plans(db)


def _read_in(db, org_id: int, path: str, user_id: int = MAYA) -> dict:
    return page_context(db, org_id, user_id, GoalSurfaceHint(surface="unsupported", page_path=path, page_title="Education Plan"))["facts"][0]


def test_co13_r1_my_education_plan_from_the_main_org_reads_the_school_the_page_shows(db):
    """UT-88: the Coach panel asks in the main org (org_id=1) on /epp?org=<school>; Coach still gets that school's plan."""
    _school_plans_asked_from_the_main_org(db)
    fact = _read_in(db, MAIN, "/orgs/default/epp?org=lincoln")
    assert [course["title"] for course in fact["courses"]] == ["English 9", "Geometry"]
    assert fact["credits"]["left"] == 22
    # No ?org=: the school that supports them, as the page picks it.
    assert [course["title"] for course in _read_in(db, MAIN, "/orgs/default/epp")["courses"]] == ["English 9", "Geometry"]


def test_co13_r3_naming_a_school_that_does_not_support_the_learner_gives_no_plan(db):
    """⚠ ?org= picks only among the learner's own supporting schools: naming another school, or another learner's, reads nothing new."""
    _school_plans_asked_from_the_main_org(db)
    from src.db.epp_courses import EppCourse

    db.add(EppCourse(course_uuid="course_cedar_leo", org_id=8, user_id=LEO, grade=12, subject="art", title=f"{LEO_SECRET} ceramics", credits=1, status="planned"))
    db.commit()
    # Maya is in Cedar but Cedar doesn't support her: naming it falls back to her own school, Lincoln.
    fact = _read_in(db, MAIN, "/orgs/default/epp?org=cedar")
    assert LEO_SECRET not in json.dumps(fact) and [course["title"] for course in fact["courses"]] == ["English 9", "Geometry"]
    # Leo isn't supported by Cedar either: his Cedar course never shows, even on his own page.
    assert "ceramics" not in json.dumps(_read_in(db, MAIN, "/orgs/default/epp?org=cedar", user_id=LEO))


def test_co13_r1_search_organizations_coach_store_and_other_pages_include_what_the_learner_sees(db):
    from src.db.payments.payments_offers import PaymentsOffer

    db.add(PaymentsOffer(org_id=ORG, payments_config_id=1, name="Summer workshop", description="Two weeks", amount=40, offer_uuid="offer_1"))
    db.add(PaymentsOffer(org_id=ORG, payments_config_id=1, name="Staff only", amount=1, offer_uuid="offer_2", is_publicly_listed=False))
    db.commit()
    assert _read(db, "/orgs/lincoln/search?q=art+school")["facts"][0]["searched_for"] == "art school"
    assert _read(db, "/orgs/lincoln/organizations")["facts"][0]["member_of"] == [{"name": "Lincoln High"}]
    assert _read(db, "/orgs/lincoln/organization/lincoln")["facts"][0]["organization"]["name"] == "Lincoln High"
    assert _read(db, "/orgs/lincoln/coach")["facts"][0]["goals"]["goals"][0]["title"] == "Senior portfolio"
    assert [offer["name"] for offer in _read(db, "/orgs/lincoln/store")["facts"][0]["offers"]] == ["Summer workshop"]
    assert _read(db, "/orgs/lincoln/store/offers/offer_1")["facts"][0]["offer"]["name"] == "Summer workshop"
    assert "offer" not in _read(db, "/orgs/lincoln/store/offers/offer_2")["facts"][0]
    assert _read(db, "/orgs/lincoln/resource/resource_maya")["facts"][0]["resource"]["title"] == "Portfolio checklist"
    other = _read(db, "/orgs/lincoln/somewhere/new", title="Somewhere")["facts"][0]
    assert other["title"] == "Somewhere" and other["can_do"] and other["goals"]["goals"][0]["title"] == "Senior portfolio"


def test_co13_r3_my_education_plan_never_shows_another_learners_courses(db):
    """⚠ Maya's Education Plan page carries none of Leo's courses; a learner the org doesn't support gets no plan."""
    _education_plans(db)
    assert LEO_SECRET not in json.dumps(_read(db, "/orgs/lincoln/epp"), default=str)
    assert LEO_SECRET in json.dumps(_read(db, "/orgs/lincoln/epp", user_id=LEO), default=str)
    from sqlmodel import delete
    from src.db.learner_support import LearnerSupport

    db.exec(delete(LearnerSupport))
    db.commit()
    fact = _read(db, "/orgs/lincoln/epp")["facts"][0]
    assert "courses" not in fact and "English 9" not in json.dumps(fact)


def test_co13_r1_a_plan_page_goes_to_the_goal_reader(db):
    with patch("src.services.goals.coach_context.require_org_membership"):
        result = _read(db, f"/orgs/lincoln/plans/{MAYA_GOAL}")
    assert result["receipt"]["status"] == "ready"
    assert result["facts"][0]["title"] == "Senior portfolio"
    assert result["receipt"]["sources"][0].get("source_type") != "page"


def test_co13_r1_page_sources_stay_visible_on_the_stored_receipt(db):
    receipt = _read(db, "/orgs/lincoln/connect")["receipt"]
    assert visible_receipt(db, receipt, ORG, MAYA)["sources"][0]["source_type"] == "page"


# R2 ------------------------------------------------------------------------------------------------------------


def test_co13_r2_page_facts_fit_in_seven_thousand_characters(db):
    for index in range(40):
        db.add(Goal(goal_uuid=f"goal_many_{index}", org_id=ORG, owner_user_id=MAYA, subject_user_id=MAYA, title=f"Goal {index} " + "x" * 150, description="y" * 300, status="active"))
    db.commit()
    result = _read(db, "/orgs/lincoln/plans")
    assert MAX_FACTS_CHARS == 7000
    assert len(json.dumps(result["facts"][0], default=str)) <= 7000
    assert result["facts"][0]["page"] and result["facts"][0]["can_do"]


def test_co13_r2_fit_shortens_the_longest_list_first():
    facts = {"page": "Saved resources", "title": "", "path": "/resources", "can_do": ["Open"], "saved_resources": [{"title": "r" * 200}] * 60, "goals": [{"title": "g"}] * 3}
    fitted, cut = page_readers.fit(facts, 7000)
    assert cut and len(json.dumps(fitted)) <= 7000
    assert len(fitted["goals"]) == 3 and 0 < len(fitted["saved_resources"]) < 60


def test_co13_r2_fit_keeps_the_page_when_nothing_else_fits():
    facts, cut = page_readers.fit({"page": "Home", "title": "", "path": "/", "can_do": [], "note": "z" * 9000}, 7000)
    assert cut and facts == {"page": "Home", "title": "", "path": "/", "can_do": []}


# R3 ⚠ ----------------------------------------------------------------------------------------------------------


def test_co13_r3_reading_pages_never_returns_another_learners_records(db):
    paths = ["/orgs/lincoln", "/orgs/lincoln/plans", "/orgs/lincoln/resources", "/orgs/lincoln/discover", "/orgs/lincoln/connect",
             "/orgs/lincoln/portfolio/badges", "/orgs/lincoln/life", "/orgs/lincoln/discover/resources/resource_leo",
             "/orgs/lincoln/coach", "/orgs/lincoln/organizations", "/orgs/lincoln/store", "/orgs/lincoln/somewhere/new",
             "/orgs/lincoln/resource/resource_leo"]
    for path in paths:
        assert LEO_SECRET not in json.dumps(_read(db, path), default=str), path
    assert "resource" not in _read(db, "/orgs/lincoln/discover/resources/resource_leo")["facts"][0]
    # The same pages read as Leo do carry his records, so the check above isn't empty by accident.
    assert LEO_SECRET in json.dumps(_read(db, "/orgs/lincoln/connect", user_id=LEO))
    assert LEO_SECRET in json.dumps(_read(db, "/orgs/lincoln/portfolio/badges", user_id=LEO))


def test_co13_r3_a_forged_path_to_another_learners_plan_gives_no_facts(db):
    with patch("src.services.goals.coach_context.require_org_membership"):
        for path in (f"/orgs/lincoln/plans/{LEO_GOAL}", f"/orgs/lincoln/plans/{LEO_GOAL}/steps/step_leo", f"/orgs/lincoln/plans/{LEO_GOAL}/steps/step_leo/activity"):
            result = _read(db, path)
            assert result["facts"] == [] and result["receipt"]["status"] == "unavailable", path
            assert LEO_SECRET not in json.dumps(result, default=str)


def test_co13_r3_api_chat_as_the_wrong_learner_never_sends_another_learners_page(advisor):
    """⚠ Maya's browser sends paths to Leo's plan, step, saved resource and pages; Coach is given none of Leo's records."""
    for path in (f"/orgs/lincoln/plans/{LEO_GOAL}", f"/orgs/lincoln/plans/{LEO_GOAL}/steps/step_leo/activity",
                 "/orgs/lincoln/discover/resources/resource_leo", "/orgs/lincoln/connect", "/orgs/lincoln/portfolio/badges", "/orgs/lincoln/resources"):
        given = advisor(path)
        assert LEO_SECRET not in json.dumps(given, default=str), path
    assert advisor("/orgs/lincoln/connect")["facts"][0]["conversations"] == [{"title": "Maya and Ms. Rivera"}]


# R4 ------------------------------------------------------------------------------------------------------------


def test_co13_r4_every_page_in_the_sandbox_picker_can_be_read(db):
    """The picker lists Home, Plans and the learner's Coach activities (sandbox_views.scenario); each reads as ready."""
    goal = db.get(Goal, 1)
    stage = GoalStage(stage_uuid="stage_maya", goal_id=goal.id, title="Build", position=0)
    db.add(stage)
    db.commit()
    db.add(GoalStep(step_uuid="step_maya", goal_id=goal.id, stage_id=stage.id, type="activity", title="Talk it through", position=0))
    db.commit()
    places = [{"path": "/"}, {"path": "/plans"}, {"path": f"/plans/{MAYA_GOAL}/steps/step_maya/activity"}]
    with patch("src.services.goals.coach_context.require_org_membership"):
        for place in places:
            result = _read(db, f"/orgs/lincoln{place['path']}" if place["path"] != "/" else "/orgs/lincoln")
            assert result["receipt"]["status"] == "ready", place


def test_co13_r4_an_empty_goal_list_is_still_read(db):
    result = page_context(db, ORG, MAYA, GoalSurfaceHint(surface="goals", visible_ids=[], page_path="/orgs/lincoln/plans"))
    assert result["receipt"]["status"] == "ready" and result["facts"][0]["page"].startswith("Goals")
    forged = page_context(db, ORG, MAYA, GoalSurfaceHint(surface="goals", visible_ids=[LEO_GOAL], page_path="/orgs/lincoln/plans"))
    assert forged["receipt"]["status"] == "ready" and LEO_SECRET not in json.dumps(forged, default=str)
