"""A step's work into the learner's portfolio (PL-6, PN-30 to PN-36).

A step can name what it goes into when it's done: a portfolio project or an experience (PN-30).
Once it's done, the learner chooses where it goes (PN-31): a new one, started from the step (its
title, its written answers as the write-up and every file and photo on it, PN-32), or one they
already have, which gets the step's media and its written answer under the step's title and date,
and nothing else about it changes (PN-33). Not now leaves the step done; the step can be sent
later (PN-36). Where it went is kept on the step's progress under ``sent`` (PN-34).

Saving never publishes anything (PN-35): the item joins the portfolio as one of its own, and the
portfolio's sharing settings decide who sees it. Only the learner whose goal it is can send a
step, and only their own uploads go with it.
"""

from __future__ import annotations

from datetime import date, datetime
from typing import Literal
from uuid import uuid4

from fastapi import HTTPException
from pydantic import BaseModel, Field
from sqlmodel import Session, select

from src.db.goals import GoalStep, StepEntry, StepStatus
from src.db.media import MediaAsset
from src.db.portfolio import ProjectItem, ProjectItemBlock, ProjectItemCreate, TimelineEntry, TimelineEntryBlock, TimelineEntryCreate
from src.db.users import PublicUser
from src.services import portfolio, portfolio_media
from src.services.goals import access, completion
from src.services.goals.goals import _value, goal_dict, step_or_404
from src.services.goals.types.step import parts_of

SENDABLE = {StepStatus.COMPLETED.value, StepStatus.SUBMITTED.value}


class StepPortfolioSend(BaseModel):
    target: Literal["new", "existing"]
    # existing: the project or experience it goes into.
    item_uuid: str | None = Field(default=None, max_length=120)
    # new: what the learner kept or changed before saving (PN-32).
    title: str = Field(default="", max_length=300)
    writeup: str = Field(default="", max_length=20000)
    # The media that goes with it: the step's files and photos the learner kept, and any they added from their uploads.
    asset_uuids: list[str] = Field(default_factory=list, max_length=60)


def _outcome(step: GoalStep) -> str:
    kind = ((step.config or {}).get("outcome") or {}).get("kind") if step.type == "step" else None
    if kind not in ("project", "experience"):
        raise HTTPException(status_code=409, detail="This step doesn't go into the portfolio")
    return kind


def _learners_step(db: Session, current_user: PublicUser, goal_uuid: str, step_uuid: str):
    goal = access.goal_or_404(db, goal_uuid)
    access.require(db, goal, current_user.id, "view_plan")
    if goal.subject_user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the learner whose goal it is can add it to their portfolio")
    step = step_or_404(db, goal, step_uuid)
    return goal, step, _outcome(step)


def _writeup(step: GoalStep, submission: dict) -> str:
    answers = submission.get("answers") or {}
    texts = [str(answers.get(part["key"]) or "").strip() for part in parts_of(step.config or {}) if part.get("kind") == "text"]
    return "\n\n".join(text for text in texts if text)


def _media(db: Session, step: GoalStep, user_id: int) -> list[dict]:
    rows = db.exec(select(MediaAsset).join(StepEntry, StepEntry.asset_id == MediaAsset.id).where(  # type: ignore[arg-type]
        StepEntry.step_id == step.id, MediaAsset.owner_user_id == user_id)).all()
    seen: dict[str, dict] = {}
    for asset in rows:
        seen.setdefault(asset.asset_uuid, {"asset_uuid": asset.asset_uuid, "name": asset.title or asset.filename or "File", "url": asset.url,
                                           "media_type": _value(asset.media_type)})
    return list(seen.values())


def _existing(db: Session, user: PublicUser, kind: str) -> list[dict]:
    mine = portfolio.get_or_create_portfolio(user, db)
    if kind == "project":
        return [{"uuid": item.project_uuid, "title": item.title} for item in db.exec(portfolio._project_query(int(mine.id))).all()]  # type: ignore[arg-type]
    return [{"uuid": item.timeline_uuid, "title": item.title} for item in db.exec(portfolio._timeline_query(int(mine.id))).all()]  # type: ignore[arg-type]


def draft(db: Session, current_user: PublicUser, goal_uuid: str, step_uuid: str) -> dict:
    """What saving would start from (PN-32), the learner's projects or experiences to pick from (PN-31), and where it went."""
    _, step, kind = _learners_step(db, current_user, goal_uuid, step_uuid)
    progress = completion.progress_view(db, step)
    submission = progress.submission or {}
    return {"kind": kind, "title": step.title, "writeup": _writeup(step, submission), "media": _media(db, step, current_user.id),
            "existing": _existing(db, current_user, kind), "sent": submission.get("sent")}


def _blocks(db: Session, user_id: int, asset_uuids: list[str], kind: str) -> list[dict]:
    """The media as portfolio blocks: photos as images, everything else as files, each one of the learner's own uploads."""
    blocks = []
    for uuid in dict.fromkeys(asset_uuids):
        data = portfolio_media.file_data(db, user_id, {"asset_uuid": uuid})
        if data["media_type"] == "image":
            blocks.append({"block_type": "image", "data": {"asset_uuid": data["asset_uuid"], "url": data["url"], "caption": ""}})
        else:
            blocks.append({"block_type": portfolio_media.FILE, "data": data})
    return blocks


def _when(progress) -> str:
    raw = str(progress.completed_at or "")[:10]
    try:
        day = date.fromisoformat(raw)
    except ValueError:
        day = date.today()
    return f"{day:%b} {day.day}, {day.year}"


def _new(db: Session, user: PublicUser, kind: str, step: GoalStep, payload: StepPortfolioSend, blocks: list[dict]) -> tuple[str, str]:
    title = (payload.title or step.title).strip()
    writeup = payload.writeup.strip()
    key = f"goal_step:{step.step_uuid}"  # A second press of Save finds the first one.
    if kind == "project":
        story = [{"block_type": "text", "data": {"text": writeup}}] if writeup else []
        cover = next((block["data"]["asset_uuid"] for block in blocks if block["block_type"] == "image"), None)
        item = portfolio.create_project(ProjectItemCreate(title=title, blocks=story + blocks, cover_asset_uuid=cover, idempotency_key=key), user, db)
        return item["project_uuid"], item["title"]
    today = date.today().isoformat()
    item = portfolio.create_timeline(TimelineEntryCreate(title=title, summary=writeup, start_date=today, blocks=blocks, idempotency_key=key), user, db)
    return item["timeline_uuid"], item["title"]


def _append(db: Session, user: PublicUser, kind: str, step: GoalStep, uuid: str, writeup: str, when: str, blocks: list[dict]) -> tuple[str, str]:
    """Adds to what's there and never changes the title or replaces anything (PN-33)."""
    mine = portfolio.get_or_create_portfolio(user, db)
    now = str(datetime.now())
    note = f"{step.title} · {when}\n{writeup}" if writeup else ""
    if kind == "project":
        item = db.exec(select(ProjectItem).where(ProjectItem.project_uuid == uuid, ProjectItem.portfolio_id == mine.id)).first()
        if item is None:
            raise HTTPException(status_code=404, detail="Project not found")
        rows = db.exec(select(ProjectItemBlock).where(ProjectItemBlock.project_item_id == item.id)).all()
        order = max((row.sort_order for row in rows), default=-1)
        for block in ([{"block_type": "text", "data": {"text": note}}] if note else []) + blocks:
            order += 1
            db.add(ProjectItemBlock(block_uuid=f"wbl_{uuid4().hex}", project_item_id=int(item.id), block_type=block["block_type"], data=block["data"],  # type: ignore[arg-type]
                                    sort_order=order, creation_date=now, update_date=now))
        item.revision += 1
        item.update_date = now
        db.add(item)
        return item.project_uuid, item.title
    entry = db.exec(select(TimelineEntry).where(TimelineEntry.timeline_uuid == uuid, TimelineEntry.portfolio_id == mine.id)).first()
    if entry is None:
        raise HTTPException(status_code=404, detail="Experience not found")
    rows = db.exec(select(TimelineEntryBlock).where(TimelineEntryBlock.timeline_entry_id == entry.id)).all()
    order = max((row.sort_order for row in rows), default=-1)
    for block in blocks:
        order += 1
        db.add(TimelineEntryBlock(block_uuid=f"jbl_{uuid4().hex}", timeline_entry_id=int(entry.id), block_type=block["block_type"], data=block["data"],  # type: ignore[arg-type]
                                  sort_order=order, creation_date=now, update_date=now))
    if note:
        entry.summary = f"{entry.summary.rstrip()}\n\n{note}" if entry.summary.strip() else note
    entry.revision += 1
    entry.update_date = now
    db.add(entry)
    return entry.timeline_uuid, entry.title


def send(db: Session, current_user: PublicUser, goal_uuid: str, step_uuid: str, payload: StepPortfolioSend) -> dict:
    goal, step, kind = _learners_step(db, current_user, goal_uuid, step_uuid)
    progress = completion.progress_for(db, step)
    if _value(progress.status) not in SENDABLE:
        raise HTTPException(status_code=409, detail="Finish the step first")
    blocks = _blocks(db, current_user.id, payload.asset_uuids, kind)
    if payload.target == "new":
        uuid, title = _new(db, current_user, kind, step, payload, blocks)
    else:
        if not payload.item_uuid:
            raise HTTPException(status_code=422, detail="Pick the one to add it to")
        uuid, title = _append(db, current_user, kind, step, payload.item_uuid, _writeup(step, progress.submission or {}), _when(progress), blocks)
    progress = completion.progress_for(db, step)
    sent = {"kind": kind, "item_uuid": uuid, "title": title, "target": payload.target, "at": str(datetime.now())}
    progress.submission = {**(progress.submission or {}), "sent": sent}
    db.add(progress)
    access.log(db, goal, current_user.id, "step.sent_to_portfolio", {"step_uuid": step.step_uuid, "kind": kind})
    db.commit()
    return {"sent": sent, "goal": goal_dict(db, goal, current_user.id)}
