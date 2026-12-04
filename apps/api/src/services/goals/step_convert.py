"""Turning one step from before v0.13.0 into the one step kind (C-1, DEV-309): pure, no database.

Per old type (the version page's C-1, revised 2026-12-02):
- task: no parts; a photo it asked for is a required photo part, a question a required written
  answer, a list a written answer holding the items already added (the list target retires).
- upload: one part per slot (image slot to photo; document or video slot to file; a link slot to a
  file part that takes links); required unless the slot was optional.
- write: one required written answer; the prompt is its label and the word limit stays.
- activity: unchanged.
- event: a step due on the event's day; time, place and link go into the description. RSVP and
  add to calendar retire; RSVPs given stay on goals, read-only.
- badge: a Complete… step for the other plan; learners who already hold its badge get it done.
  Marked for checking only when the other plan isn't findable in Discover.
- portfolio: a Complete… step on the same part of the portfolio, with the same count. Filters
  retire; learners who already have enough get it done.
- decision: a one-question activity; choices already made become its answers.
- routine: a step with the cadence in its description; past logs stay on goals, read-only.
- explore: a step with a required written answer; suggested resources become things to look at;
  boards stay on goals, read-only.
- resources: a step with its resources as things to look at; finishing after enough opens retires.
Every changed type except task, upload, write and activity is marked ``moved`` for a builder to
confirm (PB-40), saying what it was and what changed (PB-41).
"""

from __future__ import annotations

from copy import deepcopy
from datetime import datetime, timezone


LEGACY = ("task", "upload", "write", "event", "badge", "portfolio", "decision", "routine", "explore", "resources")
# Old types a builder confirms after the move (PB-40). Badge steps only when the other plan left Discover.
MARKED = {"event", "portfolio", "decision", "routine", "explore", "resources"}
OLD_LABELS = {
    "task": "Task", "upload": "Upload", "write": "Write", "event": "Event", "badge": "Badge", "portfolio": "Portfolio",
    "decision": "Decision", "routine": "Routine", "explore": "Explore", "resources": "Resources",
}
_PORTFOLIO_CHECK_PARTS = {"welcome": "welcome", "timeline": "timeline", "project": "projects", "traits": "traits", "launch": "launch", "badges": "badges"}
_WEEKDAYS = ("Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday")


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def is_legacy(spec: dict | None) -> bool:
    return isinstance(spec, dict) and spec.get("type") in LEGACY


def _moved(old: str, changes: list[str]) -> dict:
    return {"from_type": old, "changes": changes}


def _with_line(description: str, *lines: str) -> str:
    extra = "\n".join(line for line in lines if line)
    if not extra:
        return description or ""
    return f"{description.rstrip()}\n\n{extra}" if (description or "").strip() else extra


def _event_lines(config: dict) -> list[str]:
    start, end = config.get("start_time"), config.get("end_time")
    when = f"Time: {str(start)[:5]}" + (f" to {str(end)[:5]}" if end else "") if start else ""
    return [when, f"Place: {config['place']}" if config.get("place") else "", f"Link: {config['url']}" if config.get("url") else ""]


def _cadence_line(config: dict) -> str:
    cadence = config.get("cadence") or "weekly"
    days = config.get("days") or []
    action = config.get("action") or {}
    what = action.get("label") or ""
    target = int(action.get("target") or 1)
    doing = f" {target} {what}".rstrip() if action.get("kind", "list") == "list" and (what or target > 1) else (f" {what}" if what else "")
    if cadence == "daily":
        return f"Do this every day{':' if doing else '.'}{doing}"
    if cadence == "weekly":
        named = ", ".join(_WEEKDAYS[day] for day in days if 0 <= int(day) <= 6) or "once a week"
        return f"Do this every week ({named}){':' if doing else '.'}{doing}"
    return f"Do this every month (day {', '.join(str(day) for day in days) or '1'}){':' if doing else '.'}{doing}"


def _upload_part(slot: dict) -> dict:
    kinds = list(slot.get("kinds") or ["image", "document"])
    part = {"key": slot["key"], "label": slot.get("label") or "", "required": not slot.get("optional")}
    if kinds == ["image"]:
        return {**part, "kind": "photo"}
    return {**part, "kind": "file", "accepts": [kind for kind in ("document", "image", "video", "link") if kind in kinds]}


def convert_spec(spec: dict) -> dict:
    """One step from before the one step kind, in today's shape. Anything that isn't a legacy step comes back as it is.

    Decisions come back as an activity step without an activity: ``decision`` in the result holds
    what the activity is made from, for the caller to make it (``decision_activity``).
    """
    if not is_legacy(spec):
        return spec
    old = spec["type"]
    config = dict(spec.get("config") or {})
    description = spec.get("description") or ""
    out = {key: deepcopy(value) for key, value in spec.items() if key not in ("type", "config")}
    step: dict = {"parts": []}
    changes: list[str] = []
    kind = "step"

    if old == "task":
        listing = config.get("list") or None
        if config.get("photo"):
            step["parts"].append({"key": "photo", "kind": "photo", "label": "Photo", "required": True})
        if config.get("ask"):
            step["parts"].append({"key": "answer", "kind": "text", "label": "Your answer", "required": True})
        if listing:
            step["parts"].append({"key": "list", "kind": "text", "label": listing.get("label") or "Your list", "required": int(listing.get("target") or 0) > 0})
    elif old == "upload":
        step["parts"] = [_upload_part(slot) for slot in config.get("slots") or [] if isinstance(slot, dict) and slot.get("key")]
    elif old == "write":
        step["parts"] = [{"key": "answer", "kind": "text", "label": (config.get("prompt") or "Your answer")[:300], "required": True,
                          **({"max_words": config["max_words"]} if config.get("max_words") else {})}]
        if len(config.get("prompt") or "") > 300:
            description = _with_line(description, config["prompt"])
    elif old == "event":
        if config.get("date"):
            step["due_date"] = str(config["date"])[:10]
        description = _with_line(description, *_event_lines(config))
        changes = ["Due on the event's date", "Time, place and link are in the description", "RSVP and add to calendar retired"]
    elif old == "badge":
        kind = "complete"
        step = {"kind": "plan", "template_uuid": config.get("template_uuid")}
        changes = ["Now a Complete… step for the other plan: it finishes when the learner finishes that plan and earns its badge"]
    elif old == "portfolio":
        kind = "complete"
        part = config.get("part") or _PORTFOLIO_CHECK_PARTS.get(config.get("check") or "", "welcome")
        step = {"kind": "portfolio", "part": part, "count": max(1, int(config.get("count") or 1))}
        changes = ["Now a Complete… step on the portfolio, with the same count"] + (["Its filter retired"] if config.get("filter") else [])
    elif old == "decision":
        kind = "activity"
        step = {}
        out["decision"] = {"question": config.get("question") or spec.get("title") or "", "options": list(config.get("options") or []),
                           "multiple": bool(config.get("multiple")), "allow_other": bool(config.get("allow_other", True))}
        changes = ["Now a one-question activity; choices already made are its answers"]
    elif old == "routine":
        description = _with_line(description, _cadence_line(config))
        changes = ["The cadence is in the description", "Past logs stay on goals, read-only"]
    elif old == "explore":
        step["parts"] = [{"key": "answer", "kind": "text", "label": (config.get("question") or "What did you find?")[:300], "required": True}]
        step["look_at"] = [{"kind": "resource", "resource_uuid": item["resource_uuid"], "title": item.get("title") or ""}
                           for item in config.get("suggestions") or [] if isinstance(item, dict) and item.get("resource_uuid")]
        changes = ["A required written answer", "Suggested resources are things to look at", "Boards stay on goals, read-only"]
    elif old == "resources":
        step["look_at"] = [{"kind": "resource", "resource_uuid": item["resource_uuid"], "title": item.get("title") or ""}
                           for item in config.get("resources") or [] if isinstance(item, dict) and item.get("resource_uuid")]
        changes = ["Its resources are things to look at", "Finishing after enough opens retired"]

    if old in MARKED:
        step["moved"] = _moved(old, changes)
    elif old == "badge":
        out["badge_changes"] = changes
    if kind == "step" and not step.get("parts"):
        step["parts"] = []
    out.update({"type": kind, "description": description, "config": step})
    if kind != "step" and out.get("completed_by") == "staff":
        # Activities and Complete… steps finish on their own.
        out["completed_by"] = "learner"
    if kind == "complete":
        out["review_required"] = False
    return out
