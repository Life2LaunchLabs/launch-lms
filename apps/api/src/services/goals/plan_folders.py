"""A folder per plan in a learner's uploads (C-3, DEV-311; goes with PN-15 in PL-6).

``folder_for`` is the folder a plan's files go in: the plan's name. ``move_handed_in`` puts the files learners
already handed in on steps into that folder, once: only files that are the learner's own and still sit where an
upload lands by default, so a file the learner filed somewhere themselves stays put. A file handed in on two plans
goes with the first. Run it as a dry run first for the counts (scripts/move_plan_uploads.py).
"""

from __future__ import annotations

from datetime import datetime
from uuid import uuid4

from sqlmodel import Session, select

from src.db.goals import Goal, GoalStep, StepEntry
from src.db.media import MediaAsset, MediaFolder, MediaOwnerType

DEFAULT_FOLDERS = (None, "", "Uploads")
MAX_NAME = 120


def folder_for(goal: Goal) -> str:
    """The folder a plan's files go in: its name, as the learner sees it."""
    return " ".join(str(goal.title or "").split())[:MAX_NAME] or "Plan"


def _value(item) -> str:
    return str(getattr(item, "value", item) or "")


def ensure_folder(db: Session, user_id: int, name: str) -> tuple[str, bool]:
    """The learner's folder with this name (any case), made if missing. Returns its name and whether it's new."""
    for folder in db.exec(select(MediaFolder).where(MediaFolder.owner_type == MediaOwnerType.user, MediaFolder.owner_user_id == user_id)).all():
        if folder.name.lower() == name.lower():
            return folder.name, False
    now = str(datetime.now())
    db.add(MediaFolder(folder_uuid=str(uuid4()), owner_type=MediaOwnerType.user, owner_user_id=user_id, created_by_user_id=user_id, name=name, creation_date=now, update_date=now))
    db.flush()
    return name, True


def file_into_plan(db: Session, goal: Goal, asset: MediaAsset) -> None:
    """A file the learner just added to a step goes in the plan's folder (PN-15), unless they filed it somewhere
    themselves or it isn't theirs. Doesn't commit."""
    if _value(asset.owner_type) != MediaOwnerType.user.value or not goal.subject_user_id or asset.owner_user_id != goal.subject_user_id:
        return
    if asset.folder not in DEFAULT_FOLDERS:
        return
    asset.folder, _ = ensure_folder(db, int(goal.subject_user_id), folder_for(goal))
    asset.update_date = str(datetime.now())
    db.add(asset)


def move_handed_in(db: Session, dry_run: bool = False) -> dict:
    """Puts already handed-in step files into their plan's folder. Changes nothing with dry_run; never commits."""
    rows = db.exec(
        select(StepEntry, Goal, MediaAsset)
        .join(GoalStep, GoalStep.id == StepEntry.step_id)  # type: ignore[arg-type]
        .join(Goal, Goal.id == GoalStep.goal_id)  # type: ignore[arg-type]
        .join(MediaAsset, MediaAsset.id == StepEntry.asset_id)  # type: ignore[arg-type]
        .order_by(StepEntry.id)  # type: ignore[arg-type]
    ).all()
    seen: set[int] = set()
    summary = {"files": 0, "new_folders": 0, "learners": 0, "plans": 0, "left_in_their_own_folder": 0, "not_the_learners": 0, "already_moved": 0}
    learners: set[int] = set()
    plans: set[int] = set()
    made: set[tuple[int, str]] = set()
    for _entry, goal, asset in rows:
        if asset.id in seen:
            continue
        seen.add(int(asset.id))  # type: ignore[arg-type]
        if _value(asset.owner_type) != MediaOwnerType.user.value or not goal.subject_user_id or asset.owner_user_id != goal.subject_user_id:
            summary["not_the_learners"] += 1
            continue
        name = folder_for(goal)
        if (asset.folder or "").lower() == name.lower():
            summary["already_moved"] += 1
            continue
        if asset.folder not in DEFAULT_FOLDERS:
            summary["left_in_their_own_folder"] += 1
            continue
        user_id = int(goal.subject_user_id)
        if dry_run:
            key = (user_id, name.lower())
            exists = any(folder.name.lower() == name.lower() for folder in db.exec(select(MediaFolder).where(MediaFolder.owner_type == MediaOwnerType.user, MediaFolder.owner_user_id == user_id)).all())
            if not exists and key not in made:
                made.add(key)
                summary["new_folders"] += 1
        else:
            name, new = ensure_folder(db, user_id, name)
            summary["new_folders"] += int(new)
            asset.folder, asset.update_date = name, str(datetime.now())
            db.add(asset)
        summary["files"] += 1
        learners.add(user_id)
        plans.add(int(goal.id))  # type: ignore[arg-type]
    summary["learners"], summary["plans"] = len(learners), len(plans)
    if not dry_run:
        db.flush()
    return summary
