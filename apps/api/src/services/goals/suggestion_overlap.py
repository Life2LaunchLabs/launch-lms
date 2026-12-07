"""Coach's suggested changes on a goal: one per thing it changes (CO-5, DEV-326).

Coach can suggest the same change twice ("Rename to Compare three insurance quotes" and "Rename to Compare three car
insurance quotes" on one step). Only the latest suggestion for a field of a row is shown, and once the learner keeps
or drops one, the others for that field of that row go too, so a kept rename never leaves a near-twin behind.
"""

from __future__ import annotations

from datetime import datetime

CHANGED_FIELDS = {
    "change_goal_steps": ("step_uuid", ("remove", "title", "description", "stage_uuid", "stage_title")),
    "change_goal_stages": ("stage_uuid", ("remove", "title", "milestone", "timing")),
    "set_goal_details": (None, ("title", "description")),
}


def targets(operation_type: str, change: dict) -> set[str]:
    """What a change changes, as "row:field" keys; empty for anything that isn't a change."""
    if operation_type not in CHANGED_FIELDS:
        return set()
    row_key, fields = CHANGED_FIELDS[operation_type]
    row = str(change.get(row_key) or "") if row_key else "goal"
    if change.get("remove"):
        return {f"{row}:remove"}
    named = {field for field in fields if field != "remove" and change.get(field) not in (None, "")}
    if "stage_title" in named:  # moving a step by stage name or by id is the same change
        named = (named - {"stage_title"}) | {"stage_uuid"}
    return {f"{row}:{field}" for field in named}


def superseded(changes: list[tuple[str, dict, datetime, datetime | None]]) -> set[str]:
    """The local ids of pending changes to hide.

    ``changes`` is (operation type, change, when Coach made it, when the learner kept or dropped it or None), in the
    order Coach made them. A pending change is hidden when a later change covers every field it changes, or when the
    learner kept or dropped a change to one of its fields after it was made.
    """
    hidden: set[str] = set()
    for index, (operation_type, change, made, decided) in enumerate(changes):
        mine = targets(operation_type, change)
        if decided is not None or not mine:
            continue
        later = set().union(set(), *(targets(kind, other) for kind, other, _made, _decided in changes[index + 1:]))
        settled_since = set().union(set(), *(targets(kind, other) for kind, other, _made, when in changes if when is not None and when >= made))
        if mine <= later or mine & settled_since:
            hidden.add(str(change.get("local_id")))
    return hidden
