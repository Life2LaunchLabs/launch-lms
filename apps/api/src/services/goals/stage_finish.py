"""Finishing a stage (PL-7, PN-40, PN-41).

Each stage ends with a way to finish it, open once every step in the stage is done (PN-40). Excused
steps count as done, as they do everywhere else. Finishing celebrates the stage first, then lists
everything it made in one list (PN-41): what its steps put in the portfolio, and the photos and
files of steps that weren't sent anywhere.

When a stage was finished is kept on the goal's details under ``finished_stages``
({stage_uuid: ISO time}); the goal is the learner's own copy, so this is per learner. Finishing
never moves the goal on by itself: the celebration's "On to stage N" does that, as moving always has.
"""

from __future__ import annotations

from datetime import date, datetime

from fastapi import HTTPException
from sqlmodel import Session, select

from src.db.goals import DONE_STEP_STATUSES, Goal, GoalStage, GoalStep, StepEntry, StepProgress
from src.db.media import MediaAsset
from src.db.users import PublicUser
from src.services.goals import access

KEY = "finished_stages"


def finished(goal: Goal) -> dict[str, str]:
    return dict((goal.details or {}).get(KEY) or {})


def attach(goal: Goal, payload: dict) -> dict:
    """Each stage says how many of its steps are left and when it was finished (PN-40)."""
    done_at = finished(goal)
    for stage in payload.get("stages", []):
        stage["to_go"] = sum(1 for step in stage["steps"] if step.get("status") not in DONE_STEP_STATUSES)
        stage["finished_at"] = done_at.get(stage["stage_uuid"])
    return payload


def _stage(db: Session, goal: Goal, stage_uuid: str) -> GoalStage:
    stage = db.exec(select(GoalStage).where(GoalStage.stage_uuid == stage_uuid, GoalStage.goal_id == goal.id)).first()
    if stage is None:
        raise HTTPException(status_code=404, detail="Stage not found")
    return stage


def _value(value) -> str:
    return str(getattr(value, "value", value) or "")


def _plural(count: int, one: str, many: str) -> str:
    return f"{count} {one if count == 1 else many}"


def _media_line(images: int, files: int, story: bool) -> str:
    """"2 photos and a story", "1 file"."""
    bits = [text for count, text in ((images, _plural(images, "photo", "photos")), (files, _plural(files, "file", "files"))) if count]
    bits += ["a story"] if story else []
    return f"{', '.join(bits[:-1])} and {bits[-1]}" if len(bits) > 1 else "".join(bits)


def _day(value) -> date | None:
    if isinstance(value, datetime):
        return value.date()
    try:
        return date.fromisoformat(str(value or "")[:10])
    except ValueError:
        return None


def summary(db: Session, goal: Goal, stage: GoalStage) -> dict:
    """The celebration (PN-41): the stage, a few numbers, and everything it made in one list."""
    steps = db.exec(select(GoalStep).where(GoalStep.stage_id == stage.id).order_by(GoalStep.position)).all()  # type: ignore[arg-type]
    ids = [int(step.id) for step in steps]  # type: ignore[arg-type]
    progress = {row.step_id: row for row in db.exec(select(StepProgress).where(StepProgress.step_id.in_(ids))).all()} if ids else {}  # type: ignore[union-attr, attr-defined]
    media: dict[int, list[str]] = {}
    if ids:
        for step_id, kind in db.exec(select(StepEntry.step_id, MediaAsset.media_type).join(MediaAsset, MediaAsset.id == StepEntry.asset_id).where(StepEntry.step_id.in_(ids))).all():  # type: ignore[union-attr, attr-defined, arg-type]
            media.setdefault(int(step_id), []).append(_value(kind))
    made = []
    for step in steps:
        row = progress.get(int(step.id))  # type: ignore[arg-type]
        submission = (row.submission if row else None) or {}
        kinds = media.get(int(step.id), [])  # type: ignore[arg-type]
        images, files = sum(1 for kind in kinds if kind == "image"), sum(1 for kind in kinds if kind != "image")
        story = any(str(value or "").strip() for value in (submission.get("answers") or {}).values() if isinstance(value, str))
        sent = submission.get("sent")
        if sent:
            line = _media_line(images, files, story)
            label = "Project" if sent.get("kind") == "project" else "Experience"
            made.append({"kind": sent.get("kind"), "title": sent.get("title") or step.title, "item_uuid": sent.get("item_uuid"), "step_uuid": step.step_uuid,
                         "line": f"{label} · {line}" if line else label})
        elif images or files:
            made.append({"kind": "files", "title": step.title, "item_uuid": None, "step_uuid": step.step_uuid, "line": _media_line(images, files, False).capitalize()})
    stamps = [_day(row.creation_date) for row in progress.values()] + [_day(stage.start_date)]
    started = min((day for day in stamps if day), default=None)
    ended = _day(finished(goal).get(stage.stage_uuid)) or date.today()
    stages = db.exec(select(GoalStage).where(GoalStage.goal_id == goal.id).order_by(GoalStage.position)).all()  # type: ignore[arg-type]
    number = next((index + 1 for index, item in enumerate(stages) if item.id == stage.id), 1)
    following = next((item for item in stages if item.position > stage.position), None)
    return {
        "stage_uuid": stage.stage_uuid, "number": number, "title": stage.title, "milestone": stage.milestone,
        "finished_at": finished(goal).get(stage.stage_uuid),
        "steps": len(steps), "days": max(1, (ended - started).days + 1) if started else 1,
        "outcomes": sum(1 for item in made if item["kind"] != "files"), "made": made,
        "next": {"stage_uuid": following.stage_uuid, "number": number + 1, "title": following.title} if following else None,
    }


def finish(db: Session, current_user: PublicUser, goal_uuid: str, stage_uuid: str) -> dict:
    """Marks the stage finished once every step in it is done (PN-40) and returns the celebration (PN-41)."""
    from src.services.goals.goals import goal_dict

    goal = access.goal_or_404(db, goal_uuid)
    access.require(db, goal, current_user.id, "update_progress")
    if goal.subject_user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the learner working this goal finishes its stages")
    stage = _stage(db, goal, stage_uuid)
    steps = db.exec(select(GoalStep.id).where(GoalStep.stage_id == stage.id)).all()  # type: ignore[call-overload]
    if not steps:
        raise HTTPException(status_code=409, detail="This stage has no steps to finish")
    done = db.exec(select(StepProgress.step_id).where(StepProgress.step_id.in_(list(steps)), StepProgress.status.in_(list(DONE_STEP_STATUSES)))).all()  # type: ignore[union-attr, attr-defined]
    left = len(steps) - len(set(done))
    if left:
        raise HTTPException(status_code=409, detail={"message": "Finish every step in this stage first", "to_go": left})
    if stage_uuid not in finished(goal):
        goal.details = {**(goal.details or {}), KEY: {**finished(goal), stage_uuid: datetime.now().isoformat(timespec="seconds")}}
        goal.update_date = str(datetime.now())
        db.add(goal)
        access.log(db, goal, current_user.id, "stage.finished", {"stage_uuid": stage_uuid})
        db.commit()
        db.refresh(goal)
    return {"stage": summary(db, goal, stage), "goal": goal_dict(db, goal, current_user.id)}


def show(db: Session, current_user: PublicUser, goal_uuid: str, stage_uuid: str) -> dict:
    """The celebration again, for a stage already finished."""
    goal = access.goal_or_404(db, goal_uuid)
    access.require(db, goal, current_user.id, "view_plan")
    stage = _stage(db, goal, stage_uuid)
    if stage_uuid not in finished(goal):
        raise HTTPException(status_code=409, detail="This stage isn't finished yet")
    return summary(db, goal, stage)
