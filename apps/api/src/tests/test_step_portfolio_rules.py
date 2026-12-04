"""PL-6 (DEV-295): a step's work goes into the learner's portfolio without doing it twice.

Tests are named after the rules they prove. PN-35 is a safety rule: saving to the portfolio never
publishes anything, and only the learner whose goal it is can send it, with their own uploads. Its
API tests try it as staff on the goal, as a stranger, with someone else's upload, and look for the
item on the public portfolio.
"""

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import select

import src.tests.test_goals as goal_tests
from src.core.events.database import get_db_session
from src.db.goals import StepEntryCreate, StepStatus, StepSubmission
from src.db.media import MediaAsset
from src.db.portfolio import Portfolio, PortfolioSection, ProjectItem, ProjectItemBlock, TimelineEntry, TimelineEntryBlock, TimelineProjectLink
from src.routers import goals as goals_router
from src.security.auth import get_current_user
from src.services import portfolio
from src.services.goals import entries, goals, templates
from src.tests.test_goals import ADMIN, LEARNER, NOW, OTHER, _issue, _published, _status, _step, _user

PARTS = [{"key": "pics", "kind": "photo", "label": "Photos of the painting"}, {"key": "doc", "kind": "file", "label": "Artist statement", "required": False},
         {"key": "story", "kind": "text", "label": "The story behind it"}]


def _session():
    original = goal_tests.create_engine
    goal_tests.create_engine = lambda url, **kwargs: original(url, poolclass=StaticPool, **kwargs)
    try:
        db = goal_tests._session()
    finally:
        goal_tests.create_engine = original
    for model in (PortfolioSection, ProjectItem, ProjectItemBlock, TimelineEntry, TimelineEntryBlock, TimelineProjectLink):
        model.__table__.create(db.get_bind(), checkfirst=True)  # type: ignore[attr-defined]
    return db


def _api(db, user_id: int) -> TestClient:
    app = FastAPI()
    app.include_router(goals_router.router, prefix="/goals")
    app.dependency_overrides[get_db_session] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: _user(user_id)
    return TestClient(app)


def _asset(db, uuid: str, media_type: str = "image", owner: int = LEARNER) -> None:
    db.add(MediaAsset(asset_uuid=uuid, owner_user_id=owner, owner_type="user", media_type=media_type, source_type="upload", filename=f"{uuid}.bin",
                      title=uuid, url=f"https://files.example.com/{uuid}", creation_date=NOW, update_date=NOW))
    db.commit()


def _done_step(db, kind: str = "project", title: str = "Find my senior capstone painting"):
    """A learner's step that names an outcome, worked and completed: two photos, a statement and the story."""
    goal = _issue(db, _published(db, {"type": "step", "title": title, "config": {"parts": PARTS, "outcome": {"kind": kind}}}))
    step = _step(goals.get_goal(db, _user(LEARNER), goal.goal_uuid), title)
    for uuid, media, slot in (("pic_1", "image", "pics"), ("pic_2", "image", "pics"), ("statement", "document", "doc")):
        _asset(db, uuid, media)
        entries.add_entry(db, _user(LEARNER), goal.goal_uuid, step["step_uuid"], StepEntryCreate(kind="file", slot=slot, asset_uuid=uuid, title=uuid))
    goals.save_submission(db, _user(LEARNER), goal.goal_uuid, step["step_uuid"], StepSubmission(submission={"answers": {"story": "I painted it over the summer."}}))
    _status(db, LEARNER, goal, step, StepStatus.COMPLETED)
    return goal, step


def _project_blocks(db, uuid: str) -> list[tuple[str, dict]]:
    project = db.exec(select(ProjectItem).where(ProjectItem.project_uuid == uuid)).one()
    rows = db.exec(select(ProjectItemBlock).where(ProjectItemBlock.project_item_id == project.id).order_by(ProjectItemBlock.sort_order)).all()  # type: ignore[arg-type]
    return [(row.block_type, row.data) for row in rows]


# PN-30 ---------------------------------------------------------------------------------

def test_pn30_a_step_names_a_project_or_experience_and_setting_it_up_never_asks_new_or_existing():
    with _session() as db:
        for kind in ("project", "experience"):
            template = _published(db, {"type": "step", "title": f"Make a {kind}", "config": {"outcome": {"kind": kind}}})
            document = templates.published_version(db, template).document
            step = next(item for stage in document["stages"] for item in stage["steps"])
            assert step["config"]["outcome"] == {"kind": kind}


# PN-31, PN-32 --------------------------------------------------------------------------

def test_pn31_pn32_a_new_project_starts_filled_from_the_step_and_the_learner_can_change_it_before_saving():
    with _session() as db:
        goal, step = _done_step(db)
        api = _api(db, LEARNER)
        draft = api.get(f"/goals/{goal.goal_uuid}/steps/{step['step_uuid']}/portfolio").json()
        assert draft["kind"] == "project" and draft["title"] == "Find my senior capstone painting"
        assert draft["writeup"] == "I painted it over the summer."
        assert sorted(item["asset_uuid"] for item in draft["media"]) == ["pic_1", "pic_2", "statement"]
        assert draft["sent"] is None
        # They drop one photo and add another from their uploads, and rename it.
        _asset(db, "older_sketch")
        response = api.post(f"/goals/{goal.goal_uuid}/steps/{step['step_uuid']}/portfolio",
                            json={"target": "new", "title": "Capstone painting", "writeup": draft["writeup"], "asset_uuids": ["pic_1", "statement", "older_sketch"]})
        assert response.status_code == 200
        sent = response.json()["sent"]
        assert sent["kind"] == "project" and sent["title"] == "Capstone painting"
        blocks = _project_blocks(db, sent["item_uuid"])
        assert blocks[0] == ("text", {"text": "I painted it over the summer."})
        assert [(kind, data.get("asset_uuid")) for kind, data in blocks[1:]] == [("image", "pic_1"), ("file", "statement"), ("image", "older_sketch")]


def test_pn31_a_new_experience_starts_filled_from_the_step():
    with _session() as db:
        goal, step = _done_step(db, "experience", "Do your first job")
        response = _api(db, LEARNER).post(f"/goals/{goal.goal_uuid}/steps/{step['step_uuid']}/portfolio",
                                          json={"target": "new", "title": "Do your first job", "writeup": "I painted it over the summer.", "asset_uuids": ["pic_1"]})
        entry = db.exec(select(TimelineEntry).where(TimelineEntry.timeline_uuid == response.json()["sent"]["item_uuid"])).one()
        assert entry.title == "Do your first job" and entry.summary == "I painted it over the summer."


# PN-33 ---------------------------------------------------------------------------------

def test_pn33_adding_to_an_existing_project_adds_media_and_the_answer_under_the_step_title_and_never_changes_what_is_there():
    with _session() as db:
        goal, step = _done_step(db)
        _asset(db, "cover")
        existing = portfolio.create_project(portfolio.ProjectItemCreate(title="Senior art show", blocks=[{"block_type": "text", "data": {"text": "My show."}}]), _user(LEARNER), db)
        response = _api(db, LEARNER).post(f"/goals/{goal.goal_uuid}/steps/{step['step_uuid']}/portfolio",
                                          json={"target": "existing", "item_uuid": existing["project_uuid"], "title": "Ignored", "asset_uuids": ["pic_2"]})
        assert response.status_code == 200
        project = db.exec(select(ProjectItem).where(ProjectItem.project_uuid == existing["project_uuid"])).one()
        assert project.title == "Senior art show"
        blocks = _project_blocks(db, project.project_uuid)
        assert blocks[0] == ("text", {"text": "My show."})
        assert blocks[1][0] == "text" and blocks[1][1]["text"].startswith("Find my senior capstone painting · ")
        assert blocks[1][1]["text"].endswith("\nI painted it over the summer.")
        assert (blocks[2][0], blocks[2][1]["asset_uuid"]) == ("image", "pic_2")


def test_pn33_adding_to_an_existing_experience_appends_to_its_write_up():
    with _session() as db:
        goal, step = _done_step(db, "experience", "Do your first job")
        existing = portfolio.create_timeline(portfolio.TimelineEntryCreate(title="Summer at the cafe", summary="Barista."), _user(LEARNER), db)
        _api(db, LEARNER).post(f"/goals/{goal.goal_uuid}/steps/{step['step_uuid']}/portfolio", json={"target": "existing", "item_uuid": existing["timeline_uuid"]})
        entry = db.exec(select(TimelineEntry).where(TimelineEntry.timeline_uuid == existing["timeline_uuid"])).one()
        assert entry.title == "Summer at the cafe"
        assert entry.summary.startswith("Barista.\n\nDo your first job · ") and entry.summary.endswith("I painted it over the summer.")


# PN-34, PN-36 --------------------------------------------------------------------------

def test_pn34_the_step_then_shows_where_it_went_and_pn36_not_now_leaves_it_done_to_send_later():
    with _session() as db:
        goal, step = _done_step(db)
        # Not now: nothing is saved, the step stays done and can still be sent.
        after = _step(goals.get_goal(db, _user(LEARNER), goal.goal_uuid), step["title"])
        assert after["status"] == "completed" and "sent" not in after["submission"]
        response = _api(db, LEARNER).post(f"/goals/{goal.goal_uuid}/steps/{step['step_uuid']}/portfolio", json={"target": "new", "asset_uuids": []})
        shown = _step(response.json()["goal"], step["title"])
        assert shown["submission"]["sent"]["title"] == step["title"]
        assert _api(db, LEARNER).get(f"/goals/{goal.goal_uuid}/steps/{step['step_uuid']}/portfolio").json()["sent"]["item_uuid"] == shown["submission"]["sent"]["item_uuid"]


def test_pn31_a_step_that_is_not_done_yet_cannot_be_sent():
    with _session() as db:
        goal = _issue(db, _published(db, {"type": "step", "title": "Make it", "config": {"outcome": {"kind": "project"}}}))
        step = _step(goals.get_goal(db, _user(LEARNER), goal.goal_uuid), "Make it")
        assert _api(db, LEARNER).post(f"/goals/{goal.goal_uuid}/steps/{step['step_uuid']}/portfolio", json={"target": "new"}).status_code == 409


# PN-35 (safety) ------------------------------------------------------------------------

def test_pn35_api_saving_to_the_portfolio_never_publishes_anything():
    with _session() as db:
        goal, step = _done_step(db)
        sent = _api(db, LEARNER).post(f"/goals/{goal.goal_uuid}/steps/{step['step_uuid']}/portfolio",
                                      json={"target": "new", "asset_uuids": ["pic_1"]}).json()["sent"]
        mine = db.exec(select(Portfolio).where(Portfolio.user_id == LEARNER)).one()
        assert mine.published_at is None and mine.first_published_at is None and str(getattr(mine.visibility, "value", mine.visibility)) == "private"
        project = db.exec(select(ProjectItem).where(ProjectItem.project_uuid == sent["item_uuid"])).one()
        # The item takes the portfolio's own sharing: nobody outside sees it while the portfolio isn't published.
        with pytest.raises(HTTPException) as error:
            portfolio.get_public_project(1, "learner", project.slug, db)
        assert error.value.status_code == 404


def test_pn35_api_only_the_learner_can_send_their_step_and_only_with_their_own_uploads():
    with _session() as db:
        goal, step = _done_step(db)
        url = f"/goals/{goal.goal_uuid}/steps/{step['step_uuid']}/portfolio"
        assert _api(db, ADMIN).post(url, json={"target": "new"}).status_code == 403
        assert _api(db, ADMIN).get(url).status_code == 403
        assert _api(db, OTHER).post(url, json={"target": "new"}).status_code == 404
        _asset(db, "someone_elses", owner=ADMIN)
        assert _api(db, LEARNER).post(url, json={"target": "new", "asset_uuids": ["someone_elses"]}).status_code == 422
        assert db.exec(select(ProjectItem)).all() == []
