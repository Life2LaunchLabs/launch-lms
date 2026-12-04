"""What activity, badge, resources and step (things to look at) steps point at, for their cards: titles, images, page counts and links."""

from __future__ import annotations

from sqlmodel import Session, func, select

from src.db.goals import Goal, GoalStep, GoalTemplate
from src.db.learning import LearningActivity, LearningPage, LearningRun, LearningRunStatus
from src.db.resources import Resource
from src.services.badges.definition import badge_summary


def attach(db: Session, steps: list[GoalStep], views: dict[int, dict], goal=None) -> None:
    """Add ``reference`` to each step view that points at an activity or a plan with a badge (one query per kind).
    With the goal, Complete… plan steps also get what the other plan takes and the learner's progress on it (PL-12)."""
    activity_ids = {step.activity_id for step in steps if step.activity_id}
    template_ids = {step.badge_template_id for step in steps if step.badge_template_id}
    activities = {row.id: row for row in db.exec(select(LearningActivity).where(LearningActivity.id.in_(activity_ids))).all()} if activity_ids else {}  # type: ignore[union-attr]
    pages = dict(db.exec(select(LearningPage.activity_id, func.count()).where(LearningPage.activity_id.in_(activity_ids)).group_by(LearningPage.activity_id)).all()) if activity_ids else {}  # type: ignore[union-attr, arg-type]
    results = _run_results(db, [step for step in steps if step.activity_id])
    plans = {row.id: row for row in db.exec(select(GoalTemplate).where(GoalTemplate.id.in_(template_ids))).all()} if template_ids else {}  # type: ignore[union-attr]
    resource_uuids = {item.get("resource_uuid") for step in steps if step.type == "resources" for item in (step.config or {}).get("resources") or []}
    resource_uuids |= {item.get("resource_uuid") for step in steps if step.type == "step" for item in (step.config or {}).get("look_at") or [] if item.get("kind") == "resource"}
    resources = {row.resource_uuid: row for row in db.exec(select(Resource).where(Resource.resource_uuid.in_(resource_uuids))).all()} if resource_uuids else {}  # type: ignore[attr-defined]
    for step in steps:
        view = views[int(step.id)]  # type: ignore[arg-type]
        if step.type == "resources":
            view["reference"] = {"resources": [_resource_card(resources.get(item.get("resource_uuid")), item) for item in (step.config or {}).get("resources") or []]}
            continue
        if step.type == "step":
            # Things to look at (PB-08): links as saved, library resources as their cards.
            look_at = [_resource_card(resources.get(item.get("resource_uuid")), item) if item.get("kind") == "resource"
                       else {"title": item.get("title") or item.get("url") or "Link", "url": item.get("url") or "", "missing": False}
                       for item in (step.config or {}).get("look_at") or []]
            view["reference"] = {"look_at": [{**card, **_opened(view, item)} for card, item in zip(look_at, (step.config or {}).get("look_at") or [])]}
            continue
        activity, plan = activities.get(step.activity_id), plans.get(step.badge_template_id)
        if activity:
            view["reference"] = {"activity_uuid": activity.activity_uuid, "title": activity.title, "page_count": int(pages.get(activity.id, 0)),
                                 "result": results.get(int(step.id))}  # type: ignore[arg-type]
        elif plan:
            view["reference"] = {"template_uuid": plan.template_uuid, "title": plan.title, "thumbnail_image": plan.thumbnail_image,
                                 "badge": badge_summary(db, plan)}
        else:
            view["reference"] = None
    if goal is not None:
        from src.services.goals import complete_steps

        complete_steps.attach(db, goal, steps, views)


def _run_results(db: Session, steps: list[GoalStep]) -> dict[int, dict]:
    """The learner's latest score on each scored activity step: the score, the best one, the pass mark and the tries left (PN-62)."""
    if not steps:
        return {}
    runs = db.exec(select(LearningRun).join(Goal, Goal.id == LearningRun.goal_id)
                   .where(LearningRun.goal_step_id.in_([step.id for step in steps]), LearningRun.user_id == Goal.subject_user_id)).all()  # type: ignore[union-attr, arg-type]
    out: dict[int, dict] = {}
    for run in runs:
        result = (run.data or {}).get("completion_result") or {}
        grading = result.get("grading") or {}
        if grading.get("mode") != "pass_fail" or result.get("best_score_percent") is None:
            continue
        # Partway through another try, that try is already counted.
        retrying = bool(result.get("retaking")) and run.status != LearningRunStatus.COMPLETED
        left = result.get("tries_left")
        out[int(run.goal_step_id)] = {  # type: ignore[arg-type]
            "score_percent": result.get("score_percent"), "best_score_percent": result.get("best_score_percent"),
            "pass_mark": grading.get("minimum_score_percent"), "passed": bool(result.get("passed")),
            "show_score": grading.get("show_score") is not False, "retrying": retrying,
            "tries_used": int(result.get("tries_used") or 1) + (1 if retrying else 0),
            "tries_left": max(0, left - 1) if retrying and left is not None else left, "max_tries": grading.get("max_tries"),
            "can_retry": not retrying and not result.get("passed") and result.get("if_not_passed") in ("try_again", "redo_missed") and left != 0,
        }
    return out


def _opened(view: dict, item: dict) -> dict:
    """Whether the learner opened a thing to look at, and when they last did (PB-08), from the step's opens."""
    for entry in view.get("entries") or []:
        if entry.get("kind") != "resource" or not (entry.get("data") or {}).get("opens"):
            continue
        if (item.get("kind") == "resource" and entry.get("resource_uuid") == item.get("resource_uuid")) or (
                item.get("kind") != "resource" and not entry.get("resource_uuid") and entry.get("url") == item.get("url")):
            return {"opened": True, "opened_at": entry["data"].get("last_opened_at")}
    return {"opened": False, "opened_at": None}


def _resource_card(resource: Resource | None, item: dict) -> dict:
    """A Resources step's resource as its card shows it; one since removed keeps the title the step saved."""
    if not resource:
        return {"resource_uuid": item.get("resource_uuid"), "title": item.get("title") or "Resource", "url": "", "missing": True}
    return {
        "resource_uuid": resource.resource_uuid, "title": resource.title, "url": resource.external_url or resource.provider_url or "",
        "description": (resource.description or "")[:400], "resource_type": str(getattr(resource.resource_type, "value", resource.resource_type) or "other"),
        "provider_name": resource.provider_name or "", "cover_image_url": resource.cover_image_url or "", "estimated_time": resource.estimated_time, "missing": False,
    }
