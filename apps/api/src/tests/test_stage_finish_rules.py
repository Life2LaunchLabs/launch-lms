"""PL-7 (DEV-296): finishing a stage feels like an achievement and shows what it made.

Tests are named after the rules they prove (PN-40, PN-41).
"""

from sqlmodel import select

from src.db.goals import GoalStep, StageCreate, StepCreate, StepEntryCreate, StepProgress, StepStatus
from src.db.media import MediaAsset
from src.services.goals import completion, entries, schedule, structure
from src.tests.test_goal_sharing import _personal
from src.tests.test_goals import ADMIN, LEARNER, NOW, OTHER, _user
from src.tests.test_own_steps_rules import _api, _by_title, _session

PHOTO = {"parts": [{"key": "pic", "kind": "photo", "label": "Photos of the painting"}, {"key": "story", "kind": "text", "label": "The story", "required": False}]}


def _stage_with_steps(db) -> tuple[str, dict]:
    """A learner's goal with a stage "Pick my piece" of three steps, and a stage after it."""
    goal = _personal(db, title="Get ready for the senior art show")
    view = structure.add_stage(db, _user(LEARNER), goal["goal_uuid"], StageCreate(title="Pick my piece"))
    view = structure.add_stage(db, _user(LEARNER), view["goal_uuid"], StageCreate(title="Get it show-ready"))
    stage = next(item for item in view["stages"] if item["title"] == "Pick my piece")
    for title, config in (("Look through my sketchbooks", PHOTO), ("Find my senior capstone painting", PHOTO), ("Ask Ms. Park which pieces stand out", None)):
        view = structure.add_step(db, _user(LEARNER), view["goal_uuid"], StepCreate(type="step", title=title, stage_uuid=stage["stage_uuid"], config=config or {"parts": []}))
    schedule.set_current_stage(db, _user(LEARNER), view["goal_uuid"], stage["stage_uuid"])
    return view["goal_uuid"], stage


def _pick_stage(view: dict) -> dict:
    return next(item for item in view["stages"] if item["title"] == "Pick my piece")


def _done(api, goal_uuid: str, view: dict, title: str):
    return api.put(f"/goals/{goal_uuid}/steps/{_by_title(view, title)['step_uuid']}/status", json={"status": StepStatus.COMPLETED.value})


def _photo(db, goal_uuid: str, view: dict, title: str, uuid: str, media_type: str = "image") -> None:
    db.add(MediaAsset(asset_uuid=uuid, owner_user_id=LEARNER, owner_type="user", media_type=media_type, source_type="upload", filename=f"{uuid}.png",
                      title=uuid, url=f"https://files.example.com/{uuid}", creation_date=NOW, update_date=NOW))
    db.commit()
    entries.add_entry(db, _user(LEARNER), goal_uuid, _by_title(view, title)["step_uuid"], StepEntryCreate(kind="file", slot="pic", asset_uuid=uuid, title=uuid))


# PN-40 ---------------------------------------------------------------------------------

def test_pn40_a_stage_can_be_finished_only_once_every_step_in_it_is_done():
    with _session() as db:
        MediaAsset.__table__.create(db.get_bind(), checkfirst=True)  # type: ignore[attr-defined]
        goal_uuid, stage = _stage_with_steps(db)
        api = _api(db, LEARNER)
        view = api.get(f"/goals/{goal_uuid}").json()
        assert _pick_stage(view)["to_go"] == 3 and _pick_stage(view)["finished_at"] is None
        finish = f"/goals/{goal_uuid}/stages/{stage['stage_uuid']}/finish"
        refused = api.post(finish)
        assert refused.status_code == 409 and refused.json()["detail"]["to_go"] == 3
        _photo(db, goal_uuid, view, "Look through my sketchbooks", "sketch_1")
        for title in ("Look through my sketchbooks", "Ask Ms. Park which pieces stand out"):
            assert _done(api, goal_uuid, view, title).status_code == 200
        assert api.post(finish).json()["detail"]["to_go"] == 1
        # An excused step counts as done, as it does everywhere.
        step = db.exec(select(GoalStep).where(GoalStep.title == "Find my senior capstone painting")).one()
        progress = completion.progress_for(db, step)
        progress.status = StepStatus.EXCUSED
        db.add(progress)
        db.commit()
        response = api.post(finish)
        assert response.status_code == 200
        shown = _pick_stage(response.json()["goal"])
        assert shown["to_go"] == 0 and shown["finished_at"]
        # The stage after it is untouched, and finishing doesn't move the goal on by itself.
        assert next(item for item in response.json()["goal"]["stages"] if item["title"] == "Get it show-ready")["finished_at"] is None


def test_pn40_only_the_learner_working_the_goal_finishes_its_stages():
    with _session() as db:
        goal_uuid, stage = _stage_with_steps(db)
        finish = f"/goals/{goal_uuid}/stages/{stage['stage_uuid']}/finish"
        assert _api(db, OTHER).post(finish).status_code == 404
        assert _api(db, ADMIN).post(finish).status_code == 404  # A learner's own goal is private to them.
        assert _api(db, LEARNER).get(finish).status_code == 409


# PN-41 ---------------------------------------------------------------------------------

def test_pn41_finishing_celebrates_the_stage_then_lists_everything_it_made_in_one_list():
    with _session() as db:
        MediaAsset.__table__.create(db.get_bind(), checkfirst=True)  # type: ignore[attr-defined]
        goal_uuid, stage = _stage_with_steps(db)
        api = _api(db, LEARNER)
        view = api.get(f"/goals/{goal_uuid}").json()
        _photo(db, goal_uuid, view, "Find my senior capstone painting", "river_1")
        _photo(db, goal_uuid, view, "Find my senior capstone painting", "river_2")
        _photo(db, goal_uuid, view, "Look through my sketchbooks", "sketch_1")
        for title in ("Look through my sketchbooks", "Find my senior capstone painting", "Ask Ms. Park which pieces stand out"):
            assert _done(api, goal_uuid, view, title).status_code == 200
        # The painting step went into the portfolio as a project, with its story.
        step = db.exec(select(GoalStep).where(GoalStep.title == "Find my senior capstone painting")).one()
        progress = db.exec(select(StepProgress).where(StepProgress.step_id == step.id)).one()
        progress.submission = {"answers": {"story": "I painted the river trail."}, "sent": {"kind": "project", "item_uuid": "project_river", "title": "River trail", "target": "new"}}
        db.add(progress)
        db.commit()
        celebration = api.post(f"/goals/{goal_uuid}/stages/{stage['stage_uuid']}/finish").json()["stage"]
        assert celebration["number"] == 2 and celebration["title"] == "Pick my piece"
        assert celebration["steps"] == 3 and celebration["days"] >= 1 and celebration["outcomes"] == 1
        assert [(item["kind"], item["title"], item["line"]) for item in celebration["made"]] == [
            ("files", "Look through my sketchbooks", "1 photo"),
            ("project", "River trail", "Project · 2 photos and a story"),
        ]
        assert celebration["next"]["title"] == "Get it show-ready" and celebration["next"]["number"] == 3
        # It can be seen again later, the same.
        again = api.get(f"/goals/{goal_uuid}/stages/{stage['stage_uuid']}/finish").json()
        assert again["made"] == celebration["made"]
