"""The comparison at a fork (PL-14, TR-21 to TR-23), kept in the threshold of the phase the options come after.

The learner rates how each option fits their values, writes notes and what it takes to get in. Ranking stays on
the map (each option's `rank`), and choosing goes through the threshold's choice, which finishes Valuing (TR-23).
What the app suggests about skills comes only from what it knows: the learner's own pathway result (TR-21).
"""

from __future__ import annotations

from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, Field
from sqlmodel import Session, select

from src.db.users import PublicUser
from src.services.life_plans.thresholds import ThresholdData, _change, _option_ids

Fit = Literal["fits", "partly", "not"]
MAX_VALUES = 6


class ValuesBody(BaseModel):
    values: list[str] = Field(max_length=MAX_VALUES)


class RatingBody(BaseModel):
    option: str = Field(max_length=40)
    value: str = Field(min_length=1, max_length=60)
    fit: Fit | None = None


class OptionTextBody(BaseModel):
    option: str = Field(max_length=40)
    text: str = Field(default="", max_length=1000)


def _option(document: dict, phase: dict, option: str) -> None:
    if option not in _option_ids(document, phase):
        raise HTTPException(status_code=422, detail={"message": "That option isn't after this phase."})


def set_values(db: Session, user: PublicUser, phase_id: str, body: ValuesBody) -> dict:
    """The values the learner compares by. Ratings for a value they drop stay, in case they add it back."""
    def apply(data: ThresholdData, document: dict, phase: dict):
        seen: list[str] = []
        for value in body.values:
            text = value.strip()[:60]
            if text and text.lower() not in {s.lower() for s in seen}:
                seen.append(text)
        data.values = seen
    return _change(db, user, phase_id, apply)


def rate(db: Session, user: PublicUser, phase_id: str, body: RatingBody) -> dict:
    """TR-21: how an option fits one of the learner's values, as they rate it; a fit of None clears it."""
    def apply(data: ThresholdData, document: dict, phase: dict):
        _option(document, phase, body.option)
        if body.value not in data.values:
            raise HTTPException(status_code=422, detail={"message": "Add that value first."})
        ratings = dict(data.ratings.get(body.option, {}))
        if body.fit is None:
            ratings.pop(body.value, None)
        else:
            ratings[body.value] = body.fit
        data.ratings[body.option] = ratings
    return _change(db, user, phase_id, apply)


def _text(field: str):
    def save(db: Session, user: PublicUser, phase_id: str, body: OptionTextBody) -> dict:
        def apply(data: ThresholdData, document: dict, phase: dict):
            _option(document, phase, body.option)
            store: dict[str, str] = getattr(data, field)
            if body.text.strip():
                store[body.option] = body.text.strip()[:300 if field == "getting_in" else 1000]
            else:
                store.pop(body.option, None)
        return _change(db, user, phase_id, apply)
    return save


# TR-21: the learner's own notes on an option; TR-22: what it takes to get in, which the comparison asks for.
note = _text("notes")
getting_in = _text("getting_in")


def about_me(db: Session, user: PublicUser) -> dict:
    """What the comparison may use about the learner: their portfolio values and their pathway, if they've taken
    the profiler. Nothing is guessed when they haven't."""
    from src.db.portfolio import Portfolio, ProfileTrait
    from src.db.portfolio_records import PortfolioResult
    from src.services import pathway_profiler
    from src.services.portfolio_results import _trait_label

    portfolio = db.exec(select(Portfolio).where(Portfolio.user_id == user.id)).first()
    if not portfolio:
        return {"values": [], "pathway": None}
    traits = db.exec(select(ProfileTrait).where(ProfileTrait.portfolio_id == portfolio.id, ProfileTrait.trait_type == "value").order_by(ProfileTrait.sort_order)).all()
    result = db.exec(select(PortfolioResult).where(PortfolioResult.portfolio_id == portfolio.id, PortfolioResult.source == pathway_profiler.SOURCE,
                                                   PortfolioResult.source_reference == pathway_profiler.REFERENCE)).first()
    pathway = (result.data or {}).get("pathway") if result else None
    return {"values": [_trait_label(row.label) for row in traits][:MAX_VALUES], "pathway": pathway if pathway in pathway_profiler.PATHWAYS else None}
