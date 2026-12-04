"""The one step kind (PN-10, PB-01 to PB-08) and the Complete… step (PB-32 to PB-39).

A step is a title, a description and the parts it asks for: files, photos, a written answer, a
checkbox and at most one due date. Each part is required or optional, and the step can be
completed once every required part is saved (PN-13). A step with no parts is completed straight
from the path (PN-11). It can also name an outcome (a portfolio project or experience, PN-30)
and list things to look at (links or library resources, PB-08).

A Complete… step is done somewhere else in the app and finishes on its own when the app sees it
done: another plan finished (and its badge earned when it has one), or enough portfolio items.

Steps the move to one step kind changed (C-1, services/goals/step_kinds.py) carry ``moved`` in
their config until a builder confirms them (PB-40, PB-41). What the move couldn't fit into a part
stays on the learner's progress under ``kept``, read-only (PB-42).
"""

from __future__ import annotations

import datetime as dt
from typing import Literal

from fastapi import HTTPException
from pydantic import Field, model_validator
from sqlmodel import Session, select

from src.db.goals import GoalStep, GoalTemplate
from src.services.goals.types.base import Config, StepState, StepType, Submission

PART_KINDS = ("file", "photo", "text", "check", "date")
FILE_ACCEPTS = ("document", "image", "video", "link")


class StepPart(Config):
    key: str = Field(min_length=1, max_length=120)
    kind: Literal["file", "photo", "text", "check", "date"]
    label: str = Field(default="", max_length=300)
    required: bool = True
    # File and photo parts: how many they need, at least ("one, or at least a number", PB-04).
    min: int = Field(default=1, ge=1, le=50)
    # File parts: what they take (PB-05).
    accepts: list[Literal["document", "image", "video", "link"]] = Field(default_factory=lambda: ["document", "image"])
    # Written answers: the word limit (PB-06).
    max_words: int | None = Field(default=None, ge=1, le=20000)


class LookAt(Config):
    kind: Literal["link", "resource"]
    title: str = Field(default="", max_length=300)
    url: str = Field(default="", max_length=2000)
    resource_uuid: str | None = Field(default=None, max_length=120)


class Outcome(Config):
    kind: Literal["project", "experience"]


class Moved(Config):
    """What the move to one step kind changed (PB-41): the old type and, in words, what changed."""

    model_config = Config.model_config | {"extra": "allow"}

    from_type: str = Field(max_length=40)
    changes: list[str] = Field(default_factory=list, max_length=20)


class StepConfig(Config):
    icon: str | None = Field(default=None, max_length=60)
    parts: list[StepPart] = Field(default_factory=list, max_length=20)
    outcome: Outcome | None = None
    look_at: list[LookAt] = Field(default_factory=list, max_length=30)
    # A fixed due date carried by the step itself, such as an event's day (C-1); due_week wins in a template.
    due_date: dt.date | None = None
    moved: Moved | None = None

    @model_validator(mode="after")
    def parts_fit(self):
        keys = [part.key for part in self.parts]
        if len(keys) != len(set(keys)):
            raise ValueError("part keys must be unique")
        if sum(1 for part in self.parts if part.kind == "date") > 1:
            raise ValueError("a step has at most one due date")
        for item in self.look_at:
            if item.kind == "link" and not item.url.startswith(("https://", "http://", "/")):
                raise ValueError("links to look at must start with https://")
            if item.kind == "resource" and not item.resource_uuid:
                raise ValueError("a resource to look at needs its resource_uuid")
        return self


class StepSubmission(Submission):
    # Written answers and checkboxes, by part key. Files and photos are entries with the part key as their slot.
    answers: dict[str, str] = Field(default_factory=dict)
    checks: dict[str, bool] = Field(default_factory=dict)

    @model_validator(mode="after")
    def sizes(self):
        if len(self.answers) > 20 or len(self.checks) > 20:
            raise ValueError("too many parts")
        if any(len(text) > 100000 for text in self.answers.values()):
            raise ValueError("an answer is too long")
        return self


def _iso(data: dict) -> dict:
    if isinstance(data.get("due_date"), dt.date):
        data["due_date"] = data["due_date"].isoformat()
    return data


_PART_FIELDS = {
    "file": ("min", "accepts"), "photo": ("min",), "text": ("max_words",), "check": (), "date": (),
}


def _trim_part(part: dict) -> dict:
    """A part as stored: only the settings its kind has."""
    keep = ("key", "kind", "label", "required", *_PART_FIELDS.get(part.get("kind") or "", ()))
    return {key: part[key] for key in keep if key in part}


def parts_of(config: dict) -> list[dict]:
    return [part for part in config.get("parts") or [] if isinstance(part, dict)]


def asks_for_something(config: dict) -> bool:
    """False when the step is completed straight from the path (PN-11): no part but a due date."""
    return any(part.get("kind") != "date" for part in parts_of(config))


class Step(StepType):
    key = "step"
    label = "Step"
    config_model = StepConfig
    submission_model = StepSubmission
    entry_kinds = frozenset({"file", "link"})

    def validate_config(self, config: dict | None) -> dict:
        data = _iso(super().validate_config(config))
        data["parts"] = [_trim_part(part) for part in data.get("parts") or []]
        return data

    def validate_submission(self, data: dict | None) -> dict:
        # A Write step's answer, as clients from before the move send it, is the moved step's written answer (C-1).
        data = dict(data or {})
        if "text" in data:
            text = data.pop("text")
            data["answers"] = {"answer": str(text or ""), **(data.get("answers") or {})}
        return {key: value for key, value in super().validate_submission(data).items() if value}

    def prepare_entry(self, db: Session, step: GoalStep, done: bool, entry_kind: str, payload) -> dict:
        parts = {part["key"]: part for part in parts_of(step.config or {})}
        part = parts.get(payload.slot or "")
        if not part or part["kind"] not in ("file", "photo"):
            raise HTTPException(status_code=422, detail="Add it to one of the step's file or photo parts")
        if entry_kind == "link" and (part["kind"] == "photo" or "link" not in (part.get("accepts") or [])):
            raise HTTPException(status_code=422, detail="This part takes files, not links")
        return {}

    def _missing(self, state: StepState) -> list[dict]:
        """Required parts not saved yet, in order."""
        answers = state.submission.get("answers") or {}
        checks = state.submission.get("checks") or {}
        missing = []
        for part in parts_of(state.config):
            if not part.get("required", True):
                continue
            kind = part.get("kind")
            if kind in ("file", "photo"):
                have = sum(1 for entry in state.entries_of("file", "link") if entry.slot == part["key"])
                if have < int(part.get("min") or 1):
                    missing.append(part)
            elif kind == "text" and not str(answers.get(part["key"]) or "").strip():
                missing.append(part)
            elif kind == "check" and not checks.get(part["key"]):
                missing.append(part)
        return missing

    def completion_blocker(self, state: StepState) -> str | None:
        answers = state.submission.get("answers") or {}
        for part in parts_of(state.config):
            limit = part.get("max_words")
            if part.get("kind") == "text" and limit and len(str(answers.get(part["key"]) or "").split()) > limit:
                return f"Keep {part.get('label') or 'your answer'} under {limit} words"
        missing = self._missing(state)
        if not missing:
            return None
        part = missing[0]
        label = part.get("label") or ""
        # Mid-sentence: "Add a photo from your visit first", not "Add A photo …".
        label = label[0].lower() + label[1:] if label.startswith(("A ", "An ", "The ", "Your ")) else label
        label = label or {"file": "a file", "photo": "a photo", "text": "your answer", "check": "the checkbox"}.get(part["kind"], "it")
        return f"Add {label} first" if part["kind"] != "check" else f"Check {label} first"

    def fraction(self, state: StepState) -> float:
        required = [part for part in parts_of(state.config) if part.get("required", True) and part.get("kind") != "date"]
        if not required:
            return 0.0
        return (len(required) - len(self._missing(state))) / len(required)

    def result(self, state: StepState) -> dict | None:
        files = state.entries_of("file", "link")
        answers = {key: text for key, text in (state.submission.get("answers") or {}).items() if str(text).strip()}
        if files:
            return {"kind": "files", "files": [{"slot": entry.slot, "title": entry.title, "url": entry.url, "asset_id": entry.asset_id} for entry in files]}
        if answers:
            first = next(iter(answers.values()))
            return {"kind": "text", "text": str(first)[:280]}
        return None


COMPLETE_KINDS = ("plan", "portfolio", "phase")
# What a Complete… step can count in the portfolio (PB-39), plus the parts the move kept (C-1).
PORTFOLIO_PARTS = ("projects", "timeline", "traits", "results", "credentials", "recommendations", "badges", "welcome", "launch")
PHASE_TARGETS = ("budget", "resources", "next_phase")


class CompleteConfig(Config):
    kind: Literal["plan", "portfolio", "phase"]
    # plan: the plan to finish (and earn its badge, when it has one).
    template_uuid: str | None = Field(default=None, max_length=120)
    # portfolio: the part counted, and how many.
    part: Literal["projects", "timeline", "traits", "results", "credentials", "recommendations", "badges", "welcome", "launch"] | None = None
    # phase: what of the current phase is done (PB-39).
    target: Literal["budget", "resources", "next_phase"] | None = None
    count: int = Field(default=1, ge=1, le=50)
    # Count only what's added after the step opens (PB-38, PB-39).
    only_new: bool = False
    # What Coach should help with (PB-44).
    coach_note: str = Field(default="", max_length=600)
    moved: Moved | None = None

    @model_validator(mode="after")
    def names_its_target(self):
        if self.kind == "plan" and not self.template_uuid:
            raise ValueError("pick the plan to finish")
        if self.kind == "portfolio" and not self.part:
            raise ValueError("pick what to add to the portfolio")
        if self.kind == "phase" and not self.target:
            raise ValueError("pick what to finish in this phase")
        return self


class Complete(StepType):
    """Finished on its own when the app sees what it asks for done (PB-32, PB-38): the learner can't mark it done."""

    key = "complete"
    label = "Complete…"
    config_model = CompleteConfig
    learner_can_complete = False

    def resolve(self, db: Session, config: dict, org_id: int | None) -> dict:
        if config.get("kind") != "plan":
            return {}
        template = db.exec(select(GoalTemplate).where(GoalTemplate.template_uuid == config["template_uuid"])).first()
        if not template:
            raise HTTPException(status_code=422, detail=f"Plan not found: {config['template_uuid']}")
        # The tracked plan, in the column badge steps used, so the badge and goal hooks find it.
        return {"badge_template_id": template.id}
