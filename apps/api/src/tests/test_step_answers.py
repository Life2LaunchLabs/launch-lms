"""Answers on the step (FEED-147) and more files after hand-in (FEED-217)."""


from src.db.goals import StepEntryCreate, StepStatus
from src.db.media import MediaAsset
from src.services.goals import entries, goals
from src.tests.test_goals import LEARNER, NOW, _issue, _published, _session, _status, _step, _user


def _photo(db, uuid: str, owner: int = LEARNER) -> None:
    db.add(MediaAsset(asset_uuid=uuid, owner_user_id=owner, owner_type="user", media_type="image", source_type="upload", filename=f"{uuid}.jpg",
                      url=f"https://files.example.com/{uuid}.jpg", creation_date=NOW, update_date=NOW))
    db.commit()


def test_a_handed_in_upload_still_takes_another_file():
    with _session() as db:
        slot = {"key": "poster", "label": "Your poster", "kinds": ["image", "document"]}
        template = _published(db, {"type": "upload", "title": "Poster", "review_required": True, "config": {"slots": [slot]}}, {"type": "task", "title": "Tidy up"})
        goal = _issue(db, template)
        poster = _step(goals.get_goal(db, _user(LEARNER), goal.goal_uuid), "Poster")
        _photo(db, "asset_photo")
        entries.add_entry(db, _user(LEARNER), goal.goal_uuid, poster["step_uuid"], StepEntryCreate(kind="file", slot="poster", asset_uuid="asset_photo", title="poster.jpg"))
        poster = _step(_status(db, LEARNER, goal, _step(goals.get_goal(db, _user(LEARNER), goal.goal_uuid), "Poster"), StepStatus.SUBMITTED), "Poster")
        assert poster["status"] == "submitted"
        _photo(db, "asset_pdf")
        view = entries.add_entry(db, _user(LEARNER), goal.goal_uuid, poster["step_uuid"], StepEntryCreate(kind="file", slot="poster", asset_uuid="asset_pdf", title="poster.pdf"))
        poster = _step(view, "Poster")
        # Still waiting on review, now with both files for the reviewer.
        assert poster["status"] == "submitted" and [entry["title"] for entry in poster["entries"]] == ["poster.jpg", "poster.pdf"]
