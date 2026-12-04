"""What happens around the beats of a coach activity (CO-1 inside the CO-8 thread).

- CH-13: after an answer, Coach may show one thing to look at: one of the organization's resources that fits it.
- CH-14: a side question gets a short answer with Tell me more, and Back to the activity brings back where they were.
- CH-17: when Coach can't answer, the thread says so plainly and offers Try again or Skip this part; answers stay.

Pure state like ``activity_thread``; the caller saves it.
"""

from __future__ import annotations

from fastapi import HTTPException

from src.services.coach import activity_thread as thread

LOST = "Hmm, I lost my train of thought there. Want me to try that again?"
MAX_LOOKS = 4


def lost(state: dict, said: str) -> dict:
    """Coach couldn't answer what the learner said: say so, and keep what they said for Try again (CH-17)."""
    return thread.push(state, kind="coach", text=LOST, face="oops", failed=said[:1000])


def _open_failure(state: dict) -> dict | None:
    items = state.get("thread", [])
    last = items[-1] if items else None
    return last if last and last.get("kind") == "coach" and last.get("failed") else None


def take_failure(state: dict) -> str:
    """Try again: the failed line comes down and the learner's words go to Coach once more (no second copy of them)."""
    failure = _open_failure(state)
    if not failure:
        raise HTTPException(status_code=409, detail="There's nothing to try again")
    state["thread"] = state["thread"][:-1]
    return failure["failed"]


def skip(script: dict, state: dict) -> dict:
    """Skip this part: the beat moves on unanswered. Answers already given are kept (CH-17)."""
    failure = _open_failure(state)
    if not failure:
        raise HTTPException(status_code=409, detail="There's nothing to skip")
    failure.pop("failed", None)
    failure["skipped"] = True
    if thread.current(script, state) is None:
        raise HTTPException(status_code=422, detail="This activity is finished")
    return thread.enter(script, state, state["at"] + 1)


def back(script: dict, state: dict) -> dict:
    """Back to the activity after a side question (CH-14): the live card, or the idea being taught, comes back down."""
    beat = thread.current(script, state)
    if beat is None:
        raise HTTPException(status_code=422, detail="This activity is finished")
    if beat["kind"] == "ask":
        return thread.show_again(script, state, beat["id"])
    if beat.get("media"):
        return thread.push(state, kind="media", beat_id=beat["id"])
    lines = [line for line in beat.get("lines") or [] if line.strip()]
    return thread.push(state, kind="coach", text=lines[0], face="talk") if lines else state


def answer_text(beat: dict, value) -> str:
    """The words of an answer, to find something that fits it."""
    if isinstance(value, dict):
        return " ".join(f"{key} {item}" for key, item in value.items())
    if isinstance(value, list):
        return " ".join(str(item) for item in value)
    return str(value or "")


def look_snapshot(resource: dict) -> dict:
    """What the thread keeps of a resource Coach showed: enough to draw its card and open it."""
    return {key: resource.get(key) for key in ("resource_uuid", "title", "resource_type", "provider_name", "cover_image_url", "thumbnail_image")}


def show_look(state: dict, beat_id: str, look: str | None, offered: list[dict]) -> dict:
    """One thing to look at after an answer (CH-13), only one of those offered to Coach for this answer."""
    chosen = next((item for item in offered if look and item.get("resource_uuid") == look), None)
    if chosen:
        thread.push(state, kind="look", after=beat_id, resource=look_snapshot(chosen))
    return state
