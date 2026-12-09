"""System activities kept in data files and synced on startup (the goal launch flow, ``launch_activity.json``).

Each step names its activity and pages and a policy:

- ``seed``: created once, then left alone (only missing variable bindings are restored on its seed pages).
- ``managed``: rewritten from the data on every sync; stale pages are removed.
"""

from __future__ import annotations

from copy import deepcopy

from sqlmodel import Session, select

from src.db.goals import GoalTemplate
from src.db.learning import LearningActivity, LearningPage, LearningPageType
from src.services.learning_page_convert import find_question_block


def _merge_variable_bindings(page: LearningPage, defaults: dict) -> None:
    """Restore missing variable bindings on a seeded page without overwriting admin edits."""
    content = deepcopy(page.content or {})
    block = find_question_block(content)
    if not block:
        return
    completion_ = block.get("completion") if isinstance(block.get("completion"), dict) else {}
    existing = completion_.get("variable_bindings") if isinstance(completion_.get("variable_bindings"), dict) else {}
    for section, values in defaults.items():
        target = existing.get(section) if isinstance(existing.get(section), dict) else {}
        for key, binding in values.items():
            target.setdefault(key, binding)
        existing[section] = target
    completion_["variable_bindings"] = existing
    block["completion"] = completion_
    page.content = content


def _sync_pages(db: Session, step: dict, activity: LearningActivity, now: str) -> None:
    seeded = set(step["seed_pages"])
    desired = []
    for order, data in enumerate(step["document"]["pages"], start=1):
        desired.append(data["page_uuid"])
        page = db.exec(select(LearningPage).where(LearningPage.page_uuid == data["page_uuid"])).first()
        if page is None:
            page = LearningPage(
                page_uuid=data["page_uuid"], page_type=LearningPageType(data["page_type"]), title=data["title"],
                content=deepcopy(data["content"]), design=deepcopy(data["design"]), activity_id=int(activity.id),  # type: ignore[arg-type]
                org_id=activity.org_id, creation_date=now,
            )
        elif data["page_uuid"] in seeded:
            block = find_question_block(data.get("content")) or {}
            _merge_variable_bindings(page, deepcopy((block.get("completion") or {}).get("variable_bindings") or {}))
        else:
            page.page_type = LearningPageType(data["page_type"])
            page.title, page.content = data["title"], deepcopy(data["content"])
        page.activity_id, page.org_id = int(activity.id), activity.org_id  # type: ignore[arg-type]
        page.order, page.required, page.update_date = order, data["required"], now
        db.add(page)
    if step["policy"] == "managed":
        for stale in db.exec(select(LearningPage).where(LearningPage.activity_id == activity.id)).all():
            if stale.page_uuid not in desired:
                db.delete(stale)


def sync_activity(db: Session, template: GoalTemplate, step: dict, now: str) -> LearningActivity:
    meta = step["document"]["activity"]
    activity = db.exec(select(LearningActivity).where(LearningActivity.activity_uuid == meta["activity_uuid"])).first()
    if activity is None:
        activity = LearningActivity(
            activity_uuid=meta["activity_uuid"], org_id=template.org_id, title=meta["title"], description=meta["description"],
            icon=meta["icon"], settings=deepcopy(meta["settings"]), creation_date=now,
        )
    elif step["policy"] == "managed":
        activity.title, activity.description, activity.icon = meta["title"], meta["description"], meta["icon"]
        activity.settings = deepcopy(meta["settings"])
    activity.goal_template_id, activity.org_id = template.id, template.org_id
    activity.thumbnail_image = activity.thumbnail_image or meta["thumbnail_image"]
    activity.update_date = now
    db.add(activity)
    db.flush()
    _sync_pages(db, step, activity, now)
    return activity
