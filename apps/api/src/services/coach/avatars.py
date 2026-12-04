"""Coach's face: uploaded avatar sets (CH-50, CH-51).

The app ships a default art pack (apps/web/public/images/coach/default). A platform admin can upload a set of images
named by the same emotes and turn it on. A set can be turned on only when it has every required emote; an optional
emote it leaves out shows the set's own idle (the web does that). At most one set is on; turning a set off, or
deleting the one that is on, brings back the default pack.
"""

from __future__ import annotations

import io
from datetime import datetime
from uuid import uuid4

from fastapi import HTTPException, UploadFile
from sqlmodel import Session, select

from src.db.coach import CoachAvatarSet
from src.db.organizations import Organization
from src.db.users import PublicUser
from src.security.access.access import owner_org_id
from src.security.file_validation import validate_upload
from src.services.utils.upload_content import upload_content

REQUIRED_EMOTES = ("idle", "talk", "thinking", "cheer", "oops")
OPTIONAL_EMOTES = ("hello", "curious", "proud")
EMOTES = REQUIRED_EMOTES + OPTIONAL_EMOTES
MIN_SIZE = 240
MAX_BYTES = 5 * 1024 * 1024


def missing_required(images: dict | None) -> list[str]:
    return [emote for emote in REQUIRED_EMOTES if not (images or {}).get(emote)]


def _view(row: CoachAvatarSet) -> dict:
    images = {emote: row.images[emote] for emote in EMOTES if (row.images or {}).get(emote)}
    return {"set_uuid": row.set_uuid, "name": row.name, "images": images, "active": row.active, "missing_required": missing_required(images),
            "updated_at": row.updated_at.isoformat() if row.updated_at else None}


def _get(db: Session, set_uuid: str) -> CoachAvatarSet:
    row = db.exec(select(CoachAvatarSet).where(CoachAvatarSet.set_uuid == set_uuid)).first()
    if not row:
        raise HTTPException(status_code=404, detail="Avatar set not found")
    return row


def _save(db: Session, row: CoachAvatarSet) -> dict:
    row.updated_at = datetime.utcnow()
    db.add(row)
    db.commit()
    db.refresh(row)
    return _view(row)


def list_sets(db: Session) -> dict:
    rows = db.exec(select(CoachAvatarSet).order_by(CoachAvatarSet.created_at)).all()  # type: ignore[arg-type]
    return {"sets": [_view(row) for row in rows], "required": list(REQUIRED_EMOTES), "optional": list(OPTIONAL_EMOTES)}


def active_set(db: Session) -> dict | None:
    """The set learners see, or None for the default pack. A set that lost a required image is never served."""
    row = db.exec(select(CoachAvatarSet).where(CoachAvatarSet.active == True)).first()  # noqa: E712
    if not row or missing_required(row.images):
        return None
    view = _view(row)
    return {"set_uuid": view["set_uuid"], "images": view["images"]}


def create_set(db: Session, user: PublicUser, name: str) -> dict:
    row = CoachAvatarSet(set_uuid=f"avatarset_{uuid4()}", name=name.strip(), images={}, created_by_user_id=user.id)
    return _save(db, row)


def rename_set(db: Session, set_uuid: str, name: str) -> dict:
    row = _get(db, set_uuid)
    row.name = name.strip()
    return _save(db, row)


def _check_image(content: bytes) -> None:
    try:
        from PIL import Image

        with Image.open(io.BytesIO(content)) as image:
            width, height = image.size
    except Exception as error:  # noqa: BLE001 - any unreadable image is the same refusal
        raise HTTPException(status_code=400, detail="That file isn't an image we can read") from error
    if width != height:
        raise HTTPException(status_code=400, detail="Images must be square")
    if width < MIN_SIZE:
        raise HTTPException(status_code=400, detail=f"Images must be at least {MIN_SIZE} px")


async def upload_image(db: Session, set_uuid: str, emote: str, file: UploadFile) -> dict:
    if emote not in EMOTES:
        raise HTTPException(status_code=400, detail="Unknown emote")
    row = _get(db, set_uuid)
    _, content = validate_upload(file, ["image"], MAX_BYTES)
    _check_image(content)
    owner = db.get(Organization, owner_org_id(db))
    if not owner:
        raise HTTPException(status_code=409, detail="No platform organization")
    extension = (file.filename or "image.png").rsplit(".", 1)[-1].lower()[:5] or "png"
    name = f"{row.set_uuid}_{emote}_{uuid4().hex[:8]}.{extension}"
    await upload_content(directory="coach_avatars", type_of_dir="orgs", uuid=owner.org_uuid, file_binary=content, file_and_format=name)
    row.images = {**(row.images or {}), emote: f"/content/orgs/{owner.org_uuid}/coach_avatars/{name}"}
    return _save(db, row)


def remove_image(db: Session, set_uuid: str, emote: str) -> dict:
    row = _get(db, set_uuid)
    images = dict(row.images or {})
    images.pop(emote, None)
    row.images = images
    if row.active and missing_required(images):
        row.active = False  # A set missing a required emote can't stay on: the default pack comes back.
    return _save(db, row)


def set_active(db: Session, set_uuid: str, active: bool) -> dict:
    row = _get(db, set_uuid)
    if active:
        missing = missing_required(row.images)
        if missing:
            raise HTTPException(status_code=409, detail={"message": "Add an image for every required emote first", "missing": missing})
        for other in db.exec(select(CoachAvatarSet).where(CoachAvatarSet.active == True, CoachAvatarSet.id != row.id)).all():  # noqa: E712
            other.active = False
            db.add(other)
    row.active = active
    return _save(db, row)


def delete_set(db: Session, set_uuid: str) -> None:
    row = _get(db, set_uuid)
    db.delete(row)
    db.commit()
