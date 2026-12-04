"""A folder per plan in a learner's uploads (C-3, DEV-311): files already handed in on steps move into it."""

from sqlmodel import select

from src.db.goals import GoalStep, StepEntry
from src.db.media import MediaAsset, MediaFolder
from src.services.goals import plan_folders
from src.tests.test_goals import ADMIN, LEARNER, OTHER, _issue, _published, _session as _goal_session

STEP = {"type": "task", "title": "Hand in your essay"}


def _session():
    db = _goal_session()
    MediaFolder.__table__.create(db.get_bind(), checkfirst=True)
    return db


def _hand_in(db, goal, uuid: str, owner: int, folder: str | None = "Uploads") -> MediaAsset:
    asset = MediaAsset(asset_uuid=uuid, owner_type="user", owner_user_id=owner, source_type="upload", media_type="document", title=uuid, url=f"/content/{uuid}.pdf", folder=folder)
    db.add(asset)
    db.flush()
    step = db.exec(select(GoalStep).where(GoalStep.goal_id == goal.id)).first()
    db.add(StepEntry(entry_uuid=f"entry_{uuid}", step_id=int(step.id), kind="file", asset_id=asset.id, position=0, created_by_user_id=owner, creation_date="", update_date=""))
    db.commit()
    return asset


def _folder(db, uuid: str) -> str | None:
    return db.exec(select(MediaAsset).where(MediaAsset.asset_uuid == uuid)).one().folder


def test_c3_the_dry_run_counts_what_would_move_and_changes_nothing():
    with _session() as db:
        goal = _issue(db, _published(db, STEP))
        _hand_in(db, goal, "essay", LEARNER)
        _hand_in(db, goal, "notes", LEARNER, folder=None)
        summary = plan_folders.move_handed_in(db, dry_run=True)
        db.rollback()
        assert summary["files"] == 2 and summary["new_folders"] == 1 and summary["learners"] == 1 and summary["plans"] == 1
        assert _folder(db, "essay") == "Uploads" and _folder(db, "notes") is None
        assert db.exec(select(MediaFolder)).all() == []


def test_pn15_handed_in_files_go_into_a_folder_named_for_the_plan_once():
    with _session() as db:
        goal = _issue(db, _published(db, STEP))
        _hand_in(db, goal, "essay", LEARNER)
        summary = plan_folders.move_handed_in(db)
        db.commit()
        assert summary["files"] == 1 and summary["new_folders"] == 1
        assert _folder(db, "essay") == plan_folders.folder_for(goal) == goal.title
        folder = db.exec(select(MediaFolder)).one()
        assert (folder.owner_user_id, folder.name) == (LEARNER, goal.title)
        # Running it again moves nothing more and makes no second folder.
        again = plan_folders.move_handed_in(db)
        db.commit()
        assert again["files"] == 0 and again["already_moved"] == 1
        assert len(db.exec(select(MediaFolder)).all()) == 1


def test_c3_a_file_the_learner_filed_themselves_stays_put():
    with _session() as db:
        goal = _issue(db, _published(db, STEP))
        _hand_in(db, goal, "essay", LEARNER, folder="College stuff")
        summary = plan_folders.move_handed_in(db)
        db.commit()
        assert summary["files"] == 0 and summary["left_in_their_own_folder"] == 1
        assert _folder(db, "essay") == "College stuff"


def test_c3_only_the_learners_own_uploads_move_never_a_staff_members_or_someone_elses():
    with _session() as db:
        goal = _issue(db, _published(db, STEP))
        _hand_in(db, goal, "staff_handout", ADMIN)
        _hand_in(db, goal, "someone_else", OTHER)
        summary = plan_folders.move_handed_in(db)
        db.commit()
        assert summary["files"] == 0 and summary["not_the_learners"] == 2
        assert _folder(db, "staff_handout") == "Uploads" and _folder(db, "someone_else") == "Uploads"
        assert db.exec(select(MediaFolder)).all() == []


PHOTO_STEP = {"type": "step", "title": "Show your build", "config": {"parts": [{"key": "photo", "kind": "photo", "label": "A photo of it", "required": True}]}}


def _uploaded(db, uuid: str, owner: int, folder: str | None = "Uploads") -> MediaAsset:
    asset = MediaAsset(asset_uuid=uuid, owner_type="user", owner_user_id=owner, source_type="upload", media_type="image", title=uuid, url=f"/content/{uuid}.jpg", folder=folder)
    db.add(asset)
    db.commit()
    return asset


def _add_photo(db, goal, uuid: str, who: int):
    from src.db.goals import StepEntryCreate
    from src.services.goals import entries, goals
    from src.tests.test_goals import _step, _user

    step = _step(goals.get_goal(db, _user(who), goal.goal_uuid), PHOTO_STEP["title"])
    entries.add_entry(db, _user(who), goal.goal_uuid, step["step_uuid"], StepEntryCreate(kind="file", slot="photo", asset_uuid=uuid))


def test_pn15_a_photo_the_learner_adds_to_a_step_goes_into_the_plans_folder():
    with _session() as db:
        goal = _issue(db, _published(db, PHOTO_STEP))
        _uploaded(db, "build_photo", LEARNER)
        _add_photo(db, goal, "build_photo", LEARNER)
        assert _folder(db, "build_photo") == goal.title
        assert [(folder.owner_user_id, folder.name) for folder in db.exec(select(MediaFolder)).all()] == [(LEARNER, goal.title)]
        # A second file reuses the folder.
        _uploaded(db, "second_photo", LEARNER, folder=None)
        _add_photo(db, goal, "second_photo", LEARNER)
        assert _folder(db, "second_photo") == goal.title and len(db.exec(select(MediaFolder)).all()) == 1


def test_pn15_a_photo_the_learner_filed_themselves_stays_in_their_folder():
    with _session() as db:
        goal = _issue(db, _published(db, PHOTO_STEP))
        _uploaded(db, "build_photo", LEARNER, folder="Robotics")
        _add_photo(db, goal, "build_photo", LEARNER)
        assert _folder(db, "build_photo") == "Robotics"
