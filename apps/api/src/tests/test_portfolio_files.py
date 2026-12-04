"""Files on portfolio projects and experiences (C-2, DEV-310), which PL-6 fills from a step's files (PN-32)."""

import pytest
from fastapi import HTTPException

from src.db.media import MediaAsset
from src.db.portfolio import ProjectItemCreate, ProjectItemUpdate, TimelineEntryCreate, TimelineEntryUpdate
from src.services import portfolio as service
from src.tests.test_portfolio import _public, _session, _user


def _upload(db, uuid: str, owner: int, media_type: str = "document", title: str = "Lab report.pdf") -> MediaAsset:
    asset = MediaAsset(asset_uuid=uuid, owner_type="user", owner_user_id=owner, source_type="upload", media_type=media_type, title=title,
                       url=f"/content/users/user_{owner}/media/{uuid}.pdf", mime_type="application/pdf")
    db.add(asset)
    db.commit()
    return asset


def _people(db):
    maya, omar = _user(1, "maya"), _user(2, "omar")
    db.add(maya)
    db.add(omar)
    db.commit()
    return _public(maya), _public(omar)


def test_c2_a_project_keeps_a_file_block_read_from_the_learners_own_upload():
    with _session() as db:
        maya, _ = _people(db)
        _upload(db, "asset_report", 1)
        project = service.create_project(ProjectItemCreate(title="Water filter", blocks=[
            {"block_type": "text", "data": {"text": "How I built it"}},
            {"block_type": "file", "data": {"asset_uuid": "asset_report", "url": "https://elsewhere.example/x.pdf", "mime_type": "text/html"}},
        ]), maya, db)
        file = next(block for block in project["blocks"] if block["block_type"] == "file")
        # The url, name and type come from the upload, not from what was sent.
        assert file["data"] == {"asset_uuid": "asset_report", "url": "/content/users/user_1/media/asset_report.pdf", "name": "Lab report.pdf",
                                "mime_type": "application/pdf", "media_type": "document"}


def test_c2_an_experience_takes_photos_and_files():
    with _session() as db:
        maya, _ = _people(db)
        _upload(db, "asset_photo", 1, media_type="image", title="Day one")
        _upload(db, "asset_letter", 1, title="Offer letter.pdf")
        entry = service.create_timeline(TimelineEntryCreate(title="Summer at the clinic", blocks=[
            {"block_type": "image", "data": {"asset_uuid": "asset_photo", "url": "/content/users/user_1/media/asset_photo.pdf"}},
            {"block_type": "file", "data": {"asset_uuid": "asset_letter", "name": "My offer letter"}},
        ]), maya, db)
        assert [block["block_type"] for block in entry["blocks"]] == ["image", "file"]
        assert entry["blocks"][1]["data"]["name"] == "My offer letter"
        with pytest.raises(HTTPException) as refused:
            service.update_timeline(entry["timeline_uuid"], TimelineEntryUpdate(revision=entry["revision"], blocks=[{"block_type": "quote", "data": {"text": "Hi"}}]), maya, db)
        assert refused.value.status_code == 422


def test_c2_nobody_can_put_someone_elses_upload_on_their_portfolio():
    with _session() as db:
        maya, omar = _people(db)
        _upload(db, "asset_mayas", 1)
        # Omar names Maya's file on a new project, on an edit, and on an experience: each is refused.
        with pytest.raises(HTTPException) as refused:
            service.create_project(ProjectItemCreate(title="Not mine", blocks=[{"block_type": "file", "data": {"asset_uuid": "asset_mayas"}}]), omar, db)
        assert refused.value.status_code == 422
        own = service.create_project(ProjectItemCreate(title="Mine"), omar, db)
        with pytest.raises(HTTPException):
            service.update_project(own["project_uuid"], ProjectItemUpdate(revision=own["revision"], blocks=[{"block_type": "file", "data": {"asset_uuid": "asset_mayas"}}]), omar, db)
        with pytest.raises(HTTPException):
            service.create_timeline(TimelineEntryCreate(title="Not mine", blocks=[{"block_type": "file", "data": {"asset_uuid": "asset_mayas"}}]), omar, db)
        # Nor can a file block be an outside link with no upload behind it.
        with pytest.raises(HTTPException):
            service.create_project(ProjectItemCreate(title="Link", blocks=[{"block_type": "file", "data": {"url": "https://elsewhere.example/x.pdf"}}]), omar, db)
