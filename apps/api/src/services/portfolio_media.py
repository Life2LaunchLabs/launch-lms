"""Files on portfolio projects and experiences (C-2, DEV-310).

A project or experience can carry ``file`` blocks next to its photos, so a step's PDFs and documents can become
its media (PL-6 uses this). A file block names one of the learner's own uploads by ``asset_uuid``; the url, name
and type are read from that upload here, never taken from the request, so nobody can put someone else's file (or
an outside link posing as a file) on their portfolio.
"""

from __future__ import annotations

from fastapi import HTTPException
from sqlmodel import Session, select

from src.db.media import MediaAsset
from src.db.portfolio import Portfolio

FILE = "file"
EXPERIENCE_BLOCKS = ("image", FILE)


def _value(item) -> str:
    return str(getattr(item, "value", item) or "")


def file_data(db: Session, user_id: int, data: dict) -> dict:
    """A file block's data, rebuilt from the learner's own upload."""
    uuid = str(data.get("asset_uuid") or "")
    asset = db.exec(select(MediaAsset).where(MediaAsset.asset_uuid == uuid, MediaAsset.owner_user_id == user_id)).first() if uuid else None
    if asset is None:
        raise HTTPException(status_code=422, detail="A file has to be one of your own uploads")
    name = str(data.get("name") or asset.title or asset.filename or "File").strip()[:200]
    return {"asset_uuid": asset.asset_uuid, "url": asset.url, "name": name, "mime_type": asset.mime_type or "", "media_type": _value(asset.media_type)}


def block_data(db: Session, portfolio_id: int, block_type: str, data: dict) -> dict:
    """What a block keeps: file blocks are checked against the portfolio owner's uploads, others pass as given."""
    if block_type != FILE:
        return data
    portfolio = db.get(Portfolio, portfolio_id)
    if portfolio is None:
        raise HTTPException(status_code=404, detail="Portfolio not found")
    return file_data(db, int(portfolio.user_id), data)
