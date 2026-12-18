"""Coach's face: uploaded avatar sets (CH-50, CH-51, DEV-352).

The app ships a default art pack, the acorn (apps/web/public/images/coach/default/<style>/<emote>.svg). A platform
admin can upload a set of images named by the same emotes and turn it on. Each set has two styles: dark faces for
light backgrounds and light faces for dark ones (avatar_kit.py); images are stored as ``<style>/<emote>``. A set can
be turned on when one style has every required emote; the web shows the style that suits the learner's look and
falls back to the set's other style. An optional emote a style leaves out shows that style's idle. At most one set
is on; turning a set off, or deleting the one that is on, brings back the default pack.

Since agents (CO-9) the face is part of each agent: turning a set on or off changes that agent's working copy, and
learners see the face of the live agent's current version. A version from before agents has no face, so the set
marked ``active`` (the old switch) still serves it.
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
from src.services.coach.avatar_kit import EMOTES, OPTIONAL_EMOTES, REQUIRED_EMOTES, STYLES, expand, match_kit_file, missing_by_style, sides
from src.services.utils.upload_content import upload_content

MIN_SIZE = 240
MAX_BYTES = 5 * 1024 * 1024


def missing_required(images: dict | None) -> list[str]:
    """What the set still needs before it can be turned on: nothing once either style has every required emote."""
    return min(missing_by_style(images).values(), key=len)


def _face(db: Session, agent_uuid: str | None) -> str | None:
    from src.services.coach import agent_store

    return (agent_store.agent_for(db, agent_uuid).settings or {}).get("face")


def _view(row: CoachAvatarSet, face: str | None = None) -> dict:
    by_style = sides(row.images)
    return {"set_uuid": row.set_uuid, "name": row.name, "images": by_style["dark"], "sides": by_style, "active": row.set_uuid == face,
            "missing_required": missing_required(row.images), "missing": missing_by_style(row.images),
            "updated_at": row.updated_at.isoformat() if row.updated_at else None}


def _style(style: str) -> str:
    if style not in STYLES:
        raise HTTPException(status_code=400, detail="Unknown style")
    return style


def _get(db: Session, set_uuid: str) -> CoachAvatarSet:
    row = db.exec(select(CoachAvatarSet).where(CoachAvatarSet.set_uuid == set_uuid)).first()
    if not row:
        raise HTTPException(status_code=404, detail="Avatar set not found")
    return row


def _save(db: Session, row: CoachAvatarSet, agent_uuid: str | None = None) -> dict:
    row.updated_at = datetime.utcnow()
    db.add(row)
    db.commit()
    db.refresh(row)
    return _view(row, _face(db, agent_uuid))


def list_sets(db: Session, agent_uuid: str | None = None) -> dict:
    rows = db.exec(select(CoachAvatarSet).order_by(CoachAvatarSet.created_at)).all()  # type: ignore[arg-type]
    face = _face(db, agent_uuid)
    return {"sets": [_view(row, face) for row in rows], "required": list(REQUIRED_EMOTES), "optional": list(OPTIONAL_EMOTES)}


def active_set(db: Session) -> dict | None:
    """The set learners see: the live agent's face, or None for the default pack. A set that lost a required image is never served.
    In the Coach sandbox it is the face of the agent being tried, unsaved changes included (FEED-790)."""
    from src.services.coach.policy import draft_snapshot, live_snapshot
    from src.services.coach.sandbox import runtime_agent

    trying = runtime_agent(db)
    snapshot = draft_snapshot(db, trying) if trying is not None else live_snapshot(db)
    if "face" in snapshot:
        face = snapshot.get("face")
        row = db.exec(select(CoachAvatarSet).where(CoachAvatarSet.set_uuid == face)).first() if face else None
    else:
        row = db.exec(select(CoachAvatarSet).where(CoachAvatarSet.active == True)).first()  # noqa: E712
    if not row or missing_required(row.images):
        return None
    view = _view(row, row.set_uuid)
    return {"set_uuid": view["set_uuid"], "images": view["images"], "sides": view["sides"]}


def create_set(db: Session, user: PublicUser, name: str, agent_uuid: str | None = None) -> dict:
    row = CoachAvatarSet(set_uuid=f"avatarset_{uuid4()}", name=name.strip(), images={}, created_by_user_id=user.id)
    return _save(db, row, agent_uuid)


def rename_set(db: Session, set_uuid: str, name: str, agent_uuid: str | None = None) -> dict:
    row = _get(db, set_uuid)
    row.name = name.strip()
    return _save(db, row, agent_uuid)


FORMATS = {"PNG": "png", "JPEG": "jpg", "WEBP": "webp"}


def _check_image(content: bytes) -> str:
    """Refuses anything but a square PNG, JPEG or WebP of at least MIN_SIZE; returns the file extension to store."""
    try:
        from PIL import Image

        with Image.open(io.BytesIO(content)) as image:
            width, height = image.size
            kind = image.format or ""
    except Exception as error:  # noqa: BLE001 - any unreadable image is the same refusal
        raise HTTPException(status_code=400, detail="That file isn't an image we can read") from error
    if kind not in FORMATS:
        raise HTTPException(status_code=400, detail="Images must be PNG, JPEG or WebP")
    if width != height:
        raise HTTPException(status_code=400, detail="Images must be square")
    if width < MIN_SIZE:
        raise HTTPException(status_code=400, detail=f"Images must be at least {MIN_SIZE} px")
    return FORMATS[kind]


async def _store(db: Session, row: CoachAvatarSet, style: str, emote: str, content: bytes, extension: str) -> str:
    owner = db.get(Organization, owner_org_id(db))
    if not owner:
        raise HTTPException(status_code=409, detail="No platform organization")
    name = f"{row.set_uuid}_{style}_{emote}_{uuid4().hex[:8]}.{extension}"
    await upload_content(directory="coach_avatars", type_of_dir="orgs", uuid=owner.org_uuid, file_binary=content, file_and_format=name)
    return f"/content/orgs/{owner.org_uuid}/coach_avatars/{name}"


def _put(images: dict | None, style: str, emote: str, url: str | None) -> dict:
    images = dict(images or {})
    if style == "dark":
        images.pop(emote, None)  # an image saved before styles existed is the dark side; the new one replaces it
    if url:
        images[f"{style}/{emote}"] = url
    else:
        images.pop(f"{style}/{emote}", None)
    return images


async def upload_image(db: Session, set_uuid: str, emote: str, file: UploadFile, style: str = "dark", agent_uuid: str | None = None) -> dict:
    if emote not in EMOTES:
        raise HTTPException(status_code=400, detail="Unknown emote")
    style = _style(style)
    row = _get(db, set_uuid)
    _, content = validate_upload(file, ["image"], MAX_BYTES)
    extension = _check_image(content)
    row.images = _put(row.images, style, emote, await _store(db, row, style, emote, content, extension))
    return _save(db, row, agent_uuid)


async def upload_kit(db: Session, set_uuid: str, files: list[tuple[str, bytes]], agent_uuid: str | None = None) -> dict:
    """Adds every image of a kit (loose files, a folder or a .zip) to the set, by the emote and style its path names.
    Files that name no emote, or aren't usable images, are left out and listed with the reason."""
    row = _get(db, set_uuid)
    images, skipped = expand(files)
    added: list[str] = []
    for path, content in images:
        match = match_kit_file(path)
        if not match:
            skipped.append({"file": path, "reason": "The name doesn't say which face it is"})
            continue
        if len(content) > MAX_BYTES:
            skipped.append({"file": path, "reason": "Too large"})
            continue
        try:
            extension = _check_image(content)
        except HTTPException as refusal:
            skipped.append({"file": path, "reason": refusal.detail})
            continue
        style, emote = match
        row.images = _put(row.images, style, emote, await _store(db, row, style, emote, content, extension))
        added.append(f"{style}/{emote}")
    if not added:
        raise HTTPException(status_code=400, detail={"message": "None of those files matched a face", "skipped": skipped})
    view = _save(db, row, agent_uuid)
    return {**view, "added": added, "skipped": skipped}


def remove_image(db: Session, set_uuid: str, emote: str, style: str = "dark", agent_uuid: str | None = None) -> dict:
    style = _style(style)
    row = _get(db, set_uuid)
    images = _put(row.images, style, emote, None)
    row.images = images
    if missing_required(images):
        row.active = False  # A set missing a required emote can't stay on: the default pack comes back.
        from src.services.coach import agent_store

        for agent in agent_store.agents(db):
            if (agent.settings or {}).get("face") == row.set_uuid:
                agent_store.save_settings(db, agent, None, face=None)
    return _save(db, row, agent_uuid)


def set_active(db: Session, set_uuid: str, active: bool, agent_uuid: str | None = None) -> dict:
    """Use a set as the agent's face, or go back to the default pack. It stays an unsaved change until Save as version."""
    from src.services.coach import agent_store

    row = _get(db, set_uuid)
    agent = agent_store.agent_for(db, agent_uuid)
    if active:
        missing = missing_required(row.images)
        if missing:
            raise HTTPException(status_code=409, detail={"message": "Add an image for every required emote first", "missing": missing})
        agent_store.save_settings(db, agent, None, face=row.set_uuid)
    elif (agent.settings or {}).get("face") == row.set_uuid:
        agent_store.save_settings(db, agent, None, face=None)
    return _save(db, row, agent.agent_uuid)


def delete_set(db: Session, set_uuid: str) -> None:
    from src.services.coach import agent_store

    row = _get(db, set_uuid)
    for agent in agent_store.agents(db):
        if (agent.settings or {}).get("face") == set_uuid:
            agent_store.save_settings(db, agent, None, face=None)  # its agents go back to the default pack
    db.delete(row)
    db.commit()
