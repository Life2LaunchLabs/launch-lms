"""The goal template document: a whole template as one JSON document.

Templates are stored as this document (the draft on ``goal_template``, each
published version on ``goal_template_version``), edited in one piece by the
admin editor and the connector, and validated here through the step registry.
Stages and steps carry stable ``key`` values so versions, assignments and
issued goals can refer back to them.
"""

from __future__ import annotations

from typing import Literal
from uuid import uuid4

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from sqlmodel import Session

from src.db.goal_sharing import ALL_CAPABILITIES, DEFAULT_ROLE_DEFINITIONS
from src.services.goals.types import step_type
from src.services.goals.types.routine import upgrade_config as upgrade_routine

DOCUMENT_FORMAT = "launch-lms.goal-template"
DOCUMENT_FORMAT_VERSION = 1
MAX_STAGES = 50
MAX_STEPS = 300


class TemplateStep(BaseModel):
    model_config = ConfigDict(extra="forbid")

    key: str | None = Field(default=None, description="Keep it for existing steps; omit it for new ones.")
    type: str = Field(description="step (a step with parts), activity, or complete (a Complete… step done elsewhere in the app). Older types (task, upload, write, event, badge, portfolio, decision, routine, explore, resources) are turned into these on save.")
    title: str = Field(min_length=1, max_length=300)
    description: str = ""
    config: dict = Field(default_factory=dict, description="The type's settings.")
    materials: list[dict] = Field(default_factory=list)
    completed_by: Literal["learner", "staff"] = "learner"
    review_required: bool = Field(default=False, description="Learner steps only: staff approve it before it counts as done.")
    reviewer_guidance: str = Field(default="", max_length=4000)
    staff_guide: str = Field(default="", max_length=20000, description="For staff running the step: the lesson plan, how to lead it, what to prepare. Learners never see it.")
    staff_materials: list[dict] = Field(default_factory=list, max_length=30, description="Files and links only staff see, such as a lesson packet or answer key; the same shape as materials.")
    after: list[str] = Field(default_factory=list, description="Keys of steps that must be finished before this one opens.")
    due_week: int | None = Field(default=None, ge=1, description="Week within the stage it closes; needs the stage's duration_weeks. Without it, it closes when the stage ends.")
    requirement_node_uuids: list[str] = Field(default_factory=list)


class TemplateStage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    key: str | None = None
    title: str = Field(min_length=1, max_length=200)
    description: str = ""
    timing: str = Field(default="", max_length=120, description="Rough timing shown when there are no dates.")
    milestone: str = Field(default="", max_length=200, description="What reaching the end of the stage looks like.")
    duration_weeks: int | None = Field(default=None, ge=1, description="How long until the next stage starts, when the goal has a start date.")
    steps: list[TemplateStep] = Field(default_factory=list)


class TemplateRole(BaseModel):
    model_config = ConfigDict(extra="forbid")

    key: str = Field(min_length=1, max_length=60)
    name: str = ""
    capabilities: list[str] = Field(default_factory=list)
    grantable_role_keys: list[str] = Field(default_factory=list)


class TemplateRoles(BaseModel):
    model_config = ConfigDict(extra="forbid")

    definitions: list[TemplateRole]
    subject_role_key: str = "subject"
    staff_role_key: str = "reviewer"


class TemplateMeta(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1, max_length=200)
    description: str = ""
    instructions: str = Field(default="", description="Shown to staff when they assign the template.")


BADGE_KINDS = ("Badge", "CertificateOfCompletion", "Competency", "Certification", "Award")
BadgeKind = Literal["Badge", "CertificateOfCompletion", "Competency", "Certification", "Award"]


class TemplateBadge(BaseModel):
    """The badge finishing the plan earns. Everything else about it comes from the plan (services/badges/definition.py)."""

    model_config = ConfigDict(extra="forbid")

    kind: BadgeKind = Field(default="Badge", description="The Open Badges achievementType.")
    skills: list[str] = Field(default_factory=list, max_length=20, description="Skills it shows; the Open Badges tags.")
    style: Literal["classic", "modern", "minimal"] = Field(default="modern", description="The certificate's look.")
    name: str = Field(default="", max_length=200, description="Only when the badge is named differently from the plan.")
    image_url: str = Field(default="", max_length=1000, description="Only when the badge has its own image; otherwise the plan's.")
    human_code: str = Field(default="", max_length=60)
    field_of_study: str = Field(default="", max_length=200)
    specialization: str = Field(default="", max_length=200)
    credits_available: float | None = Field(default=None, ge=0)
    in_language: str = Field(default="", max_length=20, description="A BCP 47 language tag, such as en or es-MX.")


class GoalTemplateDocument(BaseModel):
    model_config = ConfigDict(extra="forbid")

    format: Literal["launch-lms.goal-template"] = DOCUMENT_FORMAT
    format_version: Literal[1] = DOCUMENT_FORMAT_VERSION
    template: TemplateMeta
    roles: TemplateRoles | None = None
    badge: TemplateBadge | None = Field(default=None, description="The badge finishing the plan earns; leave it out for none.")
    stages: list[TemplateStage] = Field(min_length=1, max_length=MAX_STAGES)


def default_roles() -> dict:
    return TemplateRoles(definitions=[TemplateRole(**item) for item in DEFAULT_ROLE_DEFINITIONS]).model_dump()


def empty_document(title: str, description: str = "") -> dict:
    return {
        "format": DOCUMENT_FORMAT, "format_version": DOCUMENT_FORMAT_VERSION,
        "template": {"title": title, "description": description, "instructions": ""},
        "roles": default_roles(), "stages": [{"key": _key("stage"), "title": "Stage 1", "description": "", "timing": "", "steps": []}],
    }


def _key(prefix: str) -> str:
    return f"{prefix}_{uuid4().hex[:12]}"


def upgrade_document(raw: dict) -> dict:
    """An older document in today's shape: steps open with their stage (or after the steps they
    wait on), so a template that went "in order" now has each step wait on the one before it;
    an event's reflection prompt gave way to the note every step has; a routine counted
    per week became an action on a cadence."""
    if not isinstance(raw, dict) or not isinstance(raw.get("template"), dict):
        return raw
    document = {**raw, "template": {key: value for key, value in raw["template"].items() if key != "step_order"}}
    in_order = raw["template"].get("step_order") == "in_order"
    stages = []
    for stage in raw.get("stages") or []:
        steps, previous = [], None
        for step in (stage.get("steps") or []) if isinstance(stage, dict) else []:
            step = {key: value for key, value in step.items() if key != "allow_late"} if isinstance(step, dict) else step
            if isinstance(step, dict) and step.get("type") == "event" and isinstance(step.get("config"), dict) and "reflection_prompt" in step["config"]:
                step["config"] = {key: value for key, value in step["config"].items() if key != "reflection_prompt"}
            if isinstance(step, dict) and step.get("type") == "routine" and isinstance(step.get("config"), dict):
                step["config"] = upgrade_routine(step["config"])
            if in_order and isinstance(step, dict):
                step["key"] = step.get("key") or _key("step")
                if previous and not step.get("after"):
                    step["after"] = [previous]
            previous = step.get("key") if isinstance(step, dict) else None
            steps.append(step)
        stages.append({**stage, "steps": steps} if isinstance(stage, dict) else stage)
    document["stages"] = stages
    return document


def json_schema() -> dict:
    return GoalTemplateDocument.model_json_schema()


def iter_steps(document: dict):
    for stage in document.get("stages") or []:
        for step in stage.get("steps") or []:
            yield stage, step


def validate_document(db: Session, raw: dict, org_id: int | None, *, requirement_nodes: set[str] | None = None) -> dict:
    """The document normalized: keys filled in, every step's config checked by its type.

    ``requirement_nodes`` is the set of node uuids steps may link to (None skips the check).
    """
    from src.services.goals.step_kinds import convert_document

    # Steps of the types from before v0.13.0 become today's (C-1); a template's own save converts them first, with the template.
    raw = convert_document(db, upgrade_document(raw), None, org_id)
    try:
        parsed = GoalTemplateDocument.model_validate(raw)
    except ValidationError as error:
        first = error.errors()[0]
        where = ".".join(str(part) for part in first.get("loc", ()))
        raise HTTPException(status_code=422, detail=f"{where}: {first.get('msg')}") from error
    document = parsed.model_dump()
    document["roles"] = document.get("roles") or default_roles()
    _validate_roles(document["roles"])
    if document.get("badge"):
        document["badge"] = _clean_badge(document["badge"])

    stage_keys: set[str] = set()
    step_keys: set[str] = set()
    stage_of: dict[str, int] = {}
    count = 0
    for stage_index, stage in enumerate(document["stages"]):
        stage["key"] = stage.get("key") or _key("stage")
        if stage["key"] in stage_keys:
            raise HTTPException(status_code=422, detail=f"Two stages share the key {stage['key']}")
        stage_keys.add(stage["key"])
        for step in stage["steps"]:
            count += 1
            step["key"] = step.get("key") or _key("step")
            if step["key"] in step_keys:
                raise HTTPException(status_code=422, detail=f"Two steps share the key {step['key']}")
            step_keys.add(step["key"])
            stage_of[step["key"]] = stage_index
    if count > MAX_STEPS:
        raise HTTPException(status_code=422, detail=f"A template can have at most {MAX_STEPS} steps")

    for stage, step in iter_steps(document):
        kind = step_type(step["type"])
        step["config"] = kind.validate_config(step["config"])
        kind.resolve(db, step["config"], org_id)
        if step["completed_by"] == "staff" and step["review_required"]:
            raise HTTPException(status_code=422, detail=f"{step['title']}: staff steps aren't reviewed; turn off review_required")
        if not kind.learner_can_complete and step["completed_by"] == "staff":
            raise HTTPException(status_code=422, detail=f"{step['title']}: {kind.label} steps finish on their own")
        step["after"] = list(dict.fromkeys(key for key in step["after"] if key != step["key"]))
        unknown = [key for key in step["after"] if key not in step_keys]
        if unknown:
            raise HTTPException(status_code=422, detail=f"{step['title']}: waits on a step that isn't in this template")
        # A step opens with its stage, or after steps in the same or an earlier stage (PB-15).
        if any(stage_of[key] > stage_of[step["key"]] for key in step["after"]):
            raise HTTPException(status_code=422, detail=f"{step['title']}: can only wait on steps in its own stage or an earlier one")
        if step["due_week"] and not stage.get("duration_weeks"):
            raise HTTPException(status_code=422, detail=f"{step['title']}: due_week needs the stage's duration_weeks")
        if step["due_week"] and stage.get("duration_weeks") and step["due_week"] > stage["duration_weeks"]:
            raise HTTPException(status_code=422, detail=f"{step['title']}: due_week is past the end of its stage")
        step["materials"] = [_uploaded_as_file(item) for item in step["materials"]]
        step["staff_materials"] = [_staff_material(step["title"], _uploaded_as_file(item)) for item in step["staff_materials"]]
        step["requirement_node_uuids"] = list(dict.fromkeys(step["requirement_node_uuids"]))
        if requirement_nodes is not None:
            missing = [node for node in step["requirement_node_uuids"] if node not in requirement_nodes]
            if missing:
                raise HTTPException(status_code=422, detail=f"{step['title']}: unknown requirement {missing[0]}")
    return document


def _clean_badge(badge: dict) -> dict:
    skills = list(dict.fromkeys(skill.strip()[:60] for skill in badge["skills"] if skill.strip()))
    image = badge["image_url"].strip()
    if image and not image.startswith(("https://", "/")):
        raise HTTPException(status_code=422, detail="badge.image_url: use an https address or an uploaded image")
    return {**badge, "skills": skills, "image_url": image, **{key: badge[key].strip() for key in ("name", "human_code", "field_of_study", "specialization", "in_language")}}


_MEDIA_TYPES = {"pdf": "document", "mp4": "video", "webm": "video", "mov": "video", "jpg": "image", "jpeg": "image", "png": "image", "gif": "image", "webp": "image"}


def _uploaded_as_file(item):
    """A link to the organization's own uploaded media (a /content/... path, as the connector's upload_media returns) is a file, so it reads "Open file"."""
    if not isinstance(item, dict) or item.get("kind") != "link":
        return item
    url = str(item.get("url") or "").strip()
    if url.startswith("/api/v1/content/"):
        url = url.removeprefix("/api/v1")
    if not url.startswith("/content/"):
        return item
    extension = url.rsplit(".", 1)[-1].lower() if "." in url.rsplit("/", 1)[-1] else ""
    media_type = item.get("media_type") or _MEDIA_TYPES.get(extension)
    return {**item, "kind": "file", "url": url, **({"media_type": media_type} if media_type else {})}


def _staff_material(step_title: str, item: dict) -> dict:
    """One staff-only file or link, kept to the fields the app reads; its url must be a web address."""
    if not isinstance(item, dict) or item.get("kind") not in ("link", "file", "resource"):
        raise HTTPException(status_code=422, detail=f"{step_title}: a staff material needs a kind of link, file or resource")
    url = str(item.get("url") or "").strip()
    if url and not url.startswith(("https://", "http://", "/")):
        raise HTTPException(status_code=422, detail=f"{step_title}: staff material links must start with https://")
    if not url and not item.get("resource_uuid"):
        raise HTTPException(status_code=422, detail=f"{step_title}: a staff material needs a url")
    kept = {key: str(item[key]).strip()[:300] for key in ("title", "asset_uuid", "resource_uuid", "media_type") if item.get(key)}
    return {"kind": item["kind"], **({"url": url} if url else {}), **kept}


def _validate_roles(roles: dict) -> None:
    keys = [item["key"] for item in roles["definitions"]]
    if len(keys) != len(set(keys)):
        raise HTTPException(status_code=422, detail="Role keys must be unique")
    for item in roles["definitions"]:
        unknown = set(item["capabilities"]) - ALL_CAPABILITIES
        if unknown:
            raise HTTPException(status_code=422, detail=f"Unknown capabilities: {', '.join(sorted(unknown))}")
        if set(item["grantable_role_keys"]) - set(keys):
            raise HTTPException(status_code=422, detail="A grantable role does not exist")
    for key in (roles["subject_role_key"], roles["staff_role_key"]):
        if key not in keys:
            raise HTTPException(status_code=422, detail=f"Role {key} is not defined")
