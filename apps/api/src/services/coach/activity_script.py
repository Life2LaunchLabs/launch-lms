"""A coach activity's script (CO-6, CH-70 to CH-85): beats that run top to bottom, and how Coach runs them.

The script lives in the activity's settings under ``coach_script``, so it is drafted, versioned and published with
the plan like any activity. Three beat kinds (CH-71): a Moment is full screen (CH-72), a Teach beat explains, an Ask
beat has exactly one question card (CH-78). Lines the builder writes are said exactly as written (CH-76), so a beat
has no title or body for learners: its title only names it in the script.
"""

from __future__ import annotations

from typing import Annotated, Literal
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from src.services.coach.emotes import REPLY_EMOTES

SCRIPT_KEY = "coach_script"
MAX_BEATS = 40
MAX_LINES = 6

CardType = Literal["pick_one", "pick_some", "sort", "scale", "match", "blanks", "picture", "own_words"]
# The card types learners choose from, in the order the builder offers them (CH-78).
CARD_TYPES: tuple[str, ...] = CardType.__args__  # type: ignore[attr-defined]
Emote = Literal["idle", "talk", "curious", "cheer"]
assert set(Emote.__args__) == set(REPLY_EMOTES)  # type: ignore[attr-defined]

Line = Annotated[str, Field(min_length=1, max_length=600)]
Short = Annotated[str, Field(min_length=1, max_length=80)]


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class QuickReply(_Strict):
    label: Short
    # Tapping it tells Coach to bring the next beat (CH-77).
    moves_on: bool = False


class Media(_Strict):
    kind: Literal["picture", "video"]
    url: str = Field(min_length=1, max_length=2000)
    alt: str = Field(default="", max_length=300)


class Pair(_Strict):
    left: Short
    right: Short


class Scale(_Strict):
    steps: int = Field(default=5, ge=3, le=10)
    low: str = Field(default="", max_length=60)
    high: str = Field(default="", max_length=60)


class Card(_Strict):
    """A question card of a standard activity type (CH-78); which fields count depends on its type."""

    type: CardType
    choices: list[Short] = Field(default_factory=list, max_length=12)
    # Pick some: up to this many (none means any number).
    max_picks: int | None = Field(default=None, ge=1, le=12)
    scale: Scale | None = None
    pairs: list[Pair] = Field(default_factory=list, max_length=8)
    # Fill the blanks: the sentence, with each blank as ___, and the words to tap into them.
    sentence: str = Field(default="", max_length=600)
    words: list[Short] = Field(default_factory=list, max_length=12)
    # Own words: how long an answer, and whether the card keeps their words or a short version (CH-80).
    length: Literal["word", "sentence", "paragraph"] = "sentence"
    keeps: Literal["words", "short"] = "words"
    ask_again: bool = True
    coach_can_fill: bool = True
    own_options: bool = False
    reacts: bool = True

    @model_validator(mode="after")
    def _fits_type(self) -> "Card":
        if self.type in ("pick_one", "pick_some", "sort") and len(self.choices) < 2:
            raise ValueError("A pick or sort card needs at least two choices")
        if self.type == "match" and len(self.pairs) < 2:
            raise ValueError("A match card needs at least two pairs")
        if self.type == "blanks" and "___" not in self.sentence:
            raise ValueError("A fill-the-blanks card needs a sentence with ___ for each blank")
        if self.max_picks is not None and self.choices and self.max_picks > len(self.choices):
            raise ValueError("Pick some can't ask for more picks than it has choices")
        return self


class _Beat(_Strict):
    id: str = Field(min_length=1, max_length=64)
    # Names the beat in the script only (CH-70); learners never see it (CH-76).
    title: str = Field(default="", max_length=120)


class MomentBeat(_Beat):
    kind: Literal["moment"]
    moment: Literal["start", "celebrate", "end"] = "start"
    style: Literal["plain", "coach"] = "plain"
    heading: str = Field(default="", max_length=120)
    says: str = Field(default="", max_length=600)
    button: str = Field(default="", max_length=40)
    face: Emote = "cheer"


class TeachBeat(_Beat):
    kind: Literal["teach"]
    lines: list[Line] = Field(default_factory=list, max_length=MAX_LINES)
    media: Media | None = None
    lines_after: list[Line] = Field(default_factory=list, max_length=MAX_LINES)
    background: str = Field(default="", max_length=4000)
    quick_replies: list[QuickReply] = Field(default_factory=list, max_length=4)
    moves_on_when_lands: bool = True


class AskBeat(_Beat):
    kind: Literal["ask"]
    lines: list[Line] = Field(default_factory=list, max_length=MAX_LINES)
    card: Card
    lines_after: list[Line] = Field(default_factory=list, max_length=MAX_LINES)


Beat = Annotated[MomentBeat | TeachBeat | AskBeat, Field(discriminator="kind")]


class DrawsOn(_Strict):
    """What Coach may use in this activity (CH-85)."""

    name_school: bool = True
    plan_answers: bool = True
    told_before: bool = False


class CoachStyle(_Strict):
    """The Coach tab (CH-84): a brief learners never see, and how Coach handles what the script leaves open."""

    brief: str = Field(default="", max_length=2000)
    side_questions: Literal["brief_return", "answer_fully", "later"] = "brief_return"
    cheers: Literal["none", "at_most_one", "often"] = "at_most_one"
    quiet: Literal["nudge_once", "wait"] = "nudge_once"
    draws_on: DrawsOn = Field(default_factory=DrawsOn)


class Script(_Strict):
    beats: list[Beat] = Field(default_factory=list, max_length=MAX_BEATS)
    coach: CoachStyle = Field(default_factory=CoachStyle)
    # The result card (CO-7) is built from the answers; kept as it comes until that editor lands.
    result: dict = Field(default_factory=dict)

    @model_validator(mode="after")
    def _unique_ids(self) -> "Script":
        ids = [beat.id for beat in self.beats]
        if len(ids) != len(set(ids)):
            raise ValueError("Every beat needs its own id")
        return self


class ScriptError(ValueError):
    pass


def validate_script(raw: object) -> dict:
    """The script as stored, or ScriptError naming the first problem in plain words."""
    try:
        return Script.model_validate(raw).model_dump(mode="json")
    except ValidationError as exc:
        first = exc.errors()[0]
        where = ".".join(str(part) for part in first.get("loc", ()) if part not in ("moment", "teach", "ask"))
        message = str(first.get("msg", "Invalid script")).removeprefix("Value error, ")
        raise ScriptError(f"{message} ({where})" if where else message) from exc


def beat_id() -> str:
    return f"beat_{uuid4().hex[:12]}"


def starter_script(title: str) -> dict:
    """A new coach activity: a start, one idea, one question and an end, ready to rewrite (CH-70)."""
    name = (title or "this").strip()[:80]
    return validate_script({"beats": [
        {"id": beat_id(), "kind": "moment", "title": "Start", "moment": "start", "style": "coach", "heading": name,
         "says": "This takes a few minutes. There are no wrong answers.", "button": "Let's go", "face": "cheer"},
        {"id": beat_id(), "kind": "teach", "title": "The big idea", "lines": ["Here's the idea we'll work with."],
         "quick_replies": [{"label": "Makes sense", "moves_on": True}, {"label": "Give me an example"}]},
        {"id": beat_id(), "kind": "ask", "title": "Their first answer", "lines": ["What comes to mind first?"],
         "card": {"type": "own_words"}},
        {"id": beat_id(), "kind": "moment", "title": "The end", "moment": "end", "style": "plain", "heading": "Nice work",
         "says": "Here's what you made.", "button": "Done", "face": "cheer"},
    ]})


def script_of(settings: dict | None) -> dict | None:
    """The stored script of a coach activity, or None for any other activity."""
    script = (settings or {}).get(SCRIPT_KEY)
    return script if isinstance(script, dict) else None


def answers(script: dict) -> list[dict]:
    """Every answer the script asks for, named by its question (CH-83): staff never name answers."""
    rows = []
    for beat in script.get("beats") or []:
        if beat.get("kind") != "ask":
            continue
        question = next((line for line in beat.get("lines") or [] if line.strip()), "") or beat.get("title") or "Question"
        rows.append({"beat_id": beat["id"], "question": question, "type": (beat.get("card") or {}).get("type")})
    return rows
