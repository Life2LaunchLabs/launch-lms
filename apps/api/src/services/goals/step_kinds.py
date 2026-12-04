"""The move to one step kind (C-1, DEV-309): every step from before v0.13.0 becomes a step, an
activity or a Complete… step, without losing a learner's answer.

``convert_spec`` turns one step as a template document (or a live step's fields) stores it into the
current shape. It is pure and runs on every write path too (template saves through
``document.validate_document``, live steps through ``issue.step_fields``), so the connector, Coach
and the starter JSON can still send the old types. A decision needs an activity, which only the
callers with a database can make (``decision_activity``).

``move_all`` moves what is stored: templates (draft, working document, every published version and
the library copy) and issued goals with their learners' progress. ``dry_run=True`` changes nothing
and returns the counts per old type. The migration (p7s1k3n9d2m4) calls it.

What each old type becomes is in services/goals/step_convert.py.

PB-42 (safety): the move never drops a learner's saved answer. A moved step keeps every entry it
had, and its old submission and answer stay on its progress under ``kept`` (read-only for the
learner and staff), besides whatever fits a part.
"""

from __future__ import annotations

import logging
from collections import Counter
from copy import deepcopy
from datetime import datetime
from hashlib import sha256
import json
from uuid import uuid4

from sqlmodel import Session, select

from src.db.goals import (
    DONE_STEP_STATUSES,
    Goal,
    GoalStep,
    GoalTemplate,
    GoalTemplateVersion,
    StepEntry,
    StepProgress,
)
from src.db.learning import LearningActivity, LearningPage, LearningPageProgress, LearningResponseAttempt, LearningRun, LearningRunStatus
from src.services.goals.step_convert import LEGACY, MARKED, OLD_LABELS, _moved, _now, convert_spec, is_legacy  # noqa: F401  (re-exported)

logger = logging.getLogger(__name__)


# Decisions as activities -----------------------------------------------------

def _decision_hash(decision: dict) -> str:
    return sha256(json.dumps(decision, sort_keys=True).encode()).hexdigest()[:16]


def decision_activity(db: Session, decision: dict, title: str, org_id: int, template_id: int | None, frozen_from: LearningActivity | None = None) -> LearningActivity:
    """A one-question activity asking the decision's question with its options (C-1)."""
    now = _now()
    activity = LearningActivity(
        activity_uuid=f"learning_activity_{uuid4()}", org_id=org_id, goal_template_id=template_id, title=title[:300],
        description="", settings={}, creation_date=now, update_date=now,
        frozen_from_id=frozen_from.id if frozen_from else None,
    )
    db.add(activity)
    db.flush()
    options = [{"id": str(option.get("key")), "text": str(option.get("label") or option.get("key"))} for option in decision.get("options") or [] if option.get("key")]
    many = len(options) if decision.get("multiple") else 1
    block = {
        "id": "blk_decision", "type": "question", "kind": "multiple_choice",
        "content": {"label": decision.get("question") or title, "options": options},
        "scoring": {"mode": "off", "points": 0},
        "completion": {"required": True, "min_selections": 1, "max_selections": max(1, many)},
    }
    db.add(LearningPage(
        activity_id=int(activity.id), org_id=org_id, page_uuid=f"learning_page_{uuid4()}", page_type="standard",  # type: ignore[arg-type]
        title=title[:300], order=1, required=True, content={"version": 2, "blocks": [block]}, creation_date=now, update_date=now,
    ))
    db.flush()
    if frozen_from is not None:
        from src.services.learning.activity_copy import activity_hash

        activity.frozen_hash = activity_hash(db, activity)
        db.add(activity)
    return activity


class _Activities:
    """Activities made for decisions during one move, shared by every document and goal that asks the same thing."""

    def __init__(self, db: Session):
        self.db = db
        self.working: dict[tuple[int, str], LearningActivity] = {}
        self.frozen: dict[tuple[int, str, str], LearningActivity] = {}
        self.made = 0

    def for_template(self, template: GoalTemplate, step_key: str, decision: dict, title: str, *, frozen: bool) -> LearningActivity:
        working = self.working.get((int(template.id), step_key))  # type: ignore[arg-type]
        if working is None:
            working = decision_activity(self.db, decision, title, int(template.org_id), int(template.id))  # type: ignore[arg-type]
            self.working[(int(template.id), step_key)] = working  # type: ignore[arg-type]
            self.made += 1
        if not frozen:
            return working
        key = (int(template.id), step_key, _decision_hash(decision))  # type: ignore[arg-type]
        if key not in self.frozen:
            self.frozen[key] = decision_activity(self.db, decision, title, int(template.org_id), int(template.id), frozen_from=working)  # type: ignore[arg-type]
            self.made += 1
        return self.frozen[key]


def _owner_org_id(db: Session) -> int | None:
    from src.services.orgs.owner import owner_org

    org = owner_org(db)
    return int(org.id) if org and org.id else None


def convert_document(db: Session, document: dict, template: GoalTemplate | None, org_id: int | None, *, frozen: bool = False, mark: bool = False,
                     activities: _Activities | None = None, counts: Counter | None = None) -> dict:
    """A template document with every legacy step in today's shape; a decision gets its activity made here.

    ``mark`` (the move itself) marks changed steps for a builder to confirm (PB-40). A save that sends an
    old type today makes a step of today's kind from the start, with nothing to confirm."""
    if not isinstance(document, dict) or not any(is_legacy(step) for stage in document.get("stages") or [] if isinstance(stage, dict) for step in stage.get("steps") or []):
        return document
    activities = activities or _Activities(db)
    out = deepcopy(document)
    for stage in out.get("stages") or []:
        if not isinstance(stage, dict):
            continue
        steps = []
        for raw in stage.get("steps") or []:
            if not is_legacy(raw):
                steps.append(raw)
                continue
            if counts is not None:
                counts[raw["type"]] += 1
            step = convert_spec(raw)
            decision = step.pop("decision", None)
            badge_changes = step.pop("badge_changes", None)
            if decision is not None:
                key = raw.get("key") or f"step_{uuid4().hex[:12]}"
                step["key"] = key
                if template is not None:
                    activity = activities.for_template(template, key, decision, raw.get("title") or "Decision", frozen=frozen)
                else:
                    activity = decision_activity(db, decision, raw.get("title") or "Decision", int(org_id or _owner_org_id(db) or 0), None)
                step["config"] = {"activity_uuid": activity.activity_uuid, "moved": _moved("decision", ["Now a one-question activity; choices already made are its answers"])}
            if mark and badge_changes is not None and not _findable(db, step["config"].get("template_uuid")):
                step["config"]["moved"] = _moved("badge", badge_changes + ["The other plan isn't in Discover any more"])
            if not mark:
                step["config"].pop("moved", None)
            steps.append(step)
        stage["steps"] = steps
    return out


def _findable(db: Session, template_uuid: str | None) -> bool:
    """The plan can be found and started in Discover (PB-34)."""
    from src.services.goals.plan_access import findable_in_discover

    template = db.exec(select(GoalTemplate).where(GoalTemplate.template_uuid == template_uuid)).first() if template_uuid else None
    return bool(template) and findable_in_discover(db, template)


# Moving stored steps --------------------------------------------------------

def _kept(progress: StepProgress | None, old: str) -> dict | None:
    """What the learner saved on the old step, kept read-only on the moved one (PB-42)."""
    if not progress:
        return None
    submission = {key: value for key, value in (progress.submission or {}).items() if key != "kept"}
    if not submission and not (progress.answer or "").strip():
        return None
    return {"from_type": old, "submission": submission, "answer": progress.answer or ""}


def _move_progress(db: Session, step: GoalStep, old: str, old_config: dict, progress: StepProgress | None, entries: list[StepEntry]) -> None:
    """Carry what the learner saved into the step's parts, and keep the rest under ``kept``."""
    kept = _kept(progress, old)
    answers: dict[str, str] = {}
    if old == "task":
        if (step.config or {}).get("parts") and progress and (progress.answer or "").strip() and old_config.get("ask"):
            answers["answer"] = progress.answer.strip()
        items = [entry for entry in entries if str(getattr(entry.kind, "value", entry.kind)) == "item"]
        if old_config.get("list") and items:
            answers["list"] = "\n".join(entry.title or entry.url for entry in items if entry.title or entry.url)
        if old_config.get("photo"):
            for entry in entries:
                if str(getattr(entry.kind, "value", entry.kind)) == "file" and not entry.slot:
                    entry.slot = "photo"
                    db.add(entry)
    elif old == "write" and progress:
        text = str((progress.submission or {}).get("text") or "").strip()
        if text:
            answers["answer"] = text
    elif old == "explore" and progress and (progress.answer or "").strip():
        answers["answer"] = progress.answer.strip()
    if not kept and not answers:
        return
    if progress is None:
        from src.services.goals import completion

        progress = completion.progress_for(db, step)
    progress.submission = {**({"answers": answers} if answers else {}), **({"kept": kept} if kept else {})}
    db.add(progress)


def _decision_run(db: Session, step: GoalStep, goal: Goal, activity: LearningActivity, old_config: dict, progress: StepProgress | None) -> None:
    """The learner's choices as their run of the new activity, so the activity shows them (C-1)."""
    if not progress or not goal.subject_user_id:
        return
    submission = progress.submission or {}
    choices = [str(choice) for choice in submission.get("choices") or []]
    other = str(submission.get("other") or "").strip()
    if not choices and not other:
        return
    page = db.exec(select(LearningPage).where(LearningPage.activity_id == activity.id)).first()
    if not page:
        return
    labels = {str(option.get("key")): str(option.get("label") or option.get("key")) for option in old_config.get("options") or []}
    done = str(getattr(progress.status, "value", progress.status)) in DONE_STEP_STATUSES
    now = datetime.utcnow()
    run = LearningRun(
        run_uuid=f"learning_run_{uuid4()}", activity_id=int(activity.id), org_id=int(activity.org_id), issuing_org_id=goal.org_id,  # type: ignore[arg-type]
        goal_id=goal.id, goal_step_id=step.id, user_id=int(goal.subject_user_id),
        status=LearningRunStatus.COMPLETED if done else LearningRunStatus.IN_PROGRESS, started_at=progress.completed_at or now,
        completed_at=(progress.completed_at or now) if done else None, data={"moved_from": "decision"}, creation_date=_now(), update_date=_now(),
    )
    db.add(run)
    db.flush()
    known = [choice for choice in choices if choice in labels]
    result = {"kind": "multiple_choice", "selected": known, "option_ids": known,
              "selected_labels": [labels[choice] for choice in known] + ([other] if other else []), "is_correct": None}
    attempt = LearningResponseAttempt(
        attempt_uuid=f"learning_attempt_{uuid4()}", run_id=int(run.id), page_id=int(page.id), user_id=int(goal.subject_user_id),  # type: ignore[arg-type]
        answer={"option_ids": known, **({"other": other} if other else {})}, submitted_at=run.started_at, graded_at=run.started_at, result=result,
    )
    db.add(attempt)
    db.add(LearningPageProgress(run_id=int(run.id), page_id=int(page.id), complete=True, completed_at=run.started_at,  # type: ignore[arg-type]
                                data={"attempt_uuid": attempt.attempt_uuid}, creation_date=_now(), update_date=_now()))


def _version_activity(db: Session, goal: Goal, step: GoalStep) -> LearningActivity | None:
    """The activity the goal's template version now plays for this step, after the versions moved."""
    if not goal.version_id or not step.template_key:
        return None
    version = db.get(GoalTemplateVersion, goal.version_id)
    for _stage, spec in _iter(version.document if version else {}):
        if spec.get("key") == step.template_key and spec.get("type") == "activity":
            uuid = (spec.get("config") or {}).get("activity_uuid")
            return db.exec(select(LearningActivity).where(LearningActivity.activity_uuid == uuid)).first() if uuid else None
    return None


def _iter(document: dict):
    for stage in (document or {}).get("stages") or []:
        for step in (stage.get("steps") or []) if isinstance(stage, dict) else []:
            if isinstance(step, dict):
                yield stage, step


def move_step(db: Session, goal: Goal, step: GoalStep, activities: _Activities) -> None:
    """One issued step in today's shape, with its learner's progress carried and kept."""
    from src.services.goals.types import step_type

    old = step.type
    old_config = dict(step.config or {})
    progress = db.exec(select(StepProgress).where(StepProgress.step_id == step.id)).first()
    entries = list(db.exec(select(StepEntry).where(StepEntry.step_id == step.id)).all())
    spec = convert_spec({"type": old, "title": step.title, "description": step.description, "config": old_config,
                         "completed_by": str(getattr(step.completed_by, "value", step.completed_by)), "review_required": step.review_required})
    decision = spec.pop("decision", None)
    spec.pop("badge_changes", None)
    if decision is not None:
        activity = _version_activity(db, goal, step)
        if activity is None:
            org_id = goal.org_id or _owner_org_id(db)
            activity = decision_activity(db, decision, step.title or "Decision", int(org_id or 0), goal.template_id if goal.org_id else None)
            activities.made += 1
        spec["config"] = {"activity_uuid": activity.activity_uuid}
        step.activity_id = activity.id
        _decision_run(db, step, goal, activity, old_config, progress)
    kind = step_type(spec["type"])
    # Marks for builders live on the plan (PB-40); a learner's goal carries none.
    spec["config"].pop("moved", None)
    config = kind.validate_config(spec["config"]) if spec["type"] != "activity" else spec["config"]
    step.type = spec["type"]
    step.config = config
    step.description = spec["description"]
    step.completed_by = spec.get("completed_by") or step.completed_by  # type: ignore[assignment]
    step.review_required = bool(spec.get("review_required", step.review_required))
    if step.type == "step" and config.get("due_date") and not step.due_date:
        step.due_date = datetime.fromisoformat(config["due_date"]).date()
    if step.type == "complete":
        if config.get("kind") == "plan":
            step.badge_template_id = kind.resolve(db, config, goal.org_id).get("badge_template_id") if _template_exists(db, config.get("template_uuid")) else step.badge_template_id
    step.update_date = _now()
    db.add(step)
    _move_progress(db, step, old, old_config, progress, entries)


def _template_exists(db: Session, template_uuid: str | None) -> bool:
    return bool(template_uuid) and db.exec(select(GoalTemplate.id).where(GoalTemplate.template_uuid == template_uuid)).first() is not None


def _finish_met(db: Session, goal_ids: set[int]) -> int:
    """Learners who already hold the other plan's badge, or already have enough in their portfolio, get the moved step done."""
    from src.db.badges import BadgeAward
    from src.services.goals import completion, portfolio_steps

    done = 0
    for goal_id in sorted(goal_ids):
        goal = db.get(Goal, goal_id)
        if not goal or not goal.subject_user_id:
            continue
        for step in db.exec(select(GoalStep).where(GoalStep.goal_id == goal_id, GoalStep.type == "complete")).all():
            if (step.config or {}).get("kind") != "plan" or not step.badge_template_id:
                continue
            progress = completion.progress_view(db, step)
            if str(getattr(progress.status, "value", progress.status)) in DONE_STEP_STATUSES:
                continue
            held = db.exec(select(BadgeAward.id).where(BadgeAward.user_id == goal.subject_user_id, BadgeAward.template_id == step.badge_template_id)).first()
            if held:
                completion._auto(db, step, completion.StepStatus.COMPLETED)
                done += 1
        portfolio_steps.check_goal(db, goal)
    return done


def move_all(db: Session, *, dry_run: bool = False) -> dict:
    """Move every stored step to the one step kind. Returns counts per old type, for templates and for goals.

    With ``dry_run`` nothing changes (the caller rolls back), and the counts say what would move.
    """
    template_counts: Counter = Counter()
    goal_counts: Counter = Counter()
    answers_kept = 0
    activities = _Activities(db)
    templates = list(db.exec(select(GoalTemplate).order_by(GoalTemplate.id)).all())  # type: ignore[arg-type]
    for template in templates:
        counted: Counter = Counter()
        for field in ("document", "draft", "library_document"):
            value = getattr(template, field)
            if isinstance(value, dict):
                converted = convert_document(db, value, template, template.org_id, mark=True, activities=activities, counts=counted if field == "document" else None) if not dry_run else value
                if dry_run and field == "document":
                    counted.update(step["type"] for _stage, step in _iter(value) if is_legacy(step))
                if converted is not value:
                    setattr(template, field, converted)
        template_counts.update(counted)
        db.add(template)
        for version in db.exec(select(GoalTemplateVersion).where(GoalTemplateVersion.template_id == template.id)).all():
            if dry_run or not any(is_legacy(step) for _stage, step in _iter(version.document)):
                continue
            version.document = convert_document(db, version.document, template, template.org_id, frozen=True, mark=True, activities=activities)
            db.add(version)
    db.flush()
    touched: set[int] = set()
    steps = list(db.exec(select(GoalStep).where(GoalStep.type.in_(LEGACY)).order_by(GoalStep.id)).all())  # type: ignore[attr-defined, arg-type]
    for step in steps:
        goal_counts[step.type] += 1
        progress = db.exec(select(StepProgress).where(StepProgress.step_id == step.id)).first()
        if _kept(progress, step.type):
            answers_kept += 1
        if dry_run:
            continue
        goal = db.get(Goal, step.goal_id)
        if goal is None:
            continue
        move_step(db, goal, step, activities)
        touched.add(int(goal.id))  # type: ignore[arg-type]
    db.flush()
    finished = 0 if dry_run else _finish_met(db, touched)
    summary = {
        "dry_run": dry_run, "templates": dict(sorted(template_counts.items())), "goal_steps": dict(sorted(goal_counts.items())),
        "answers_kept": answers_kept, "activities_made": activities.made, "done_on_move": finished,
    }
    logger.info("Step move: %s", summary)
    return summary
