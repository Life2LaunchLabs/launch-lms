"""A learner's run of a coach activity as one thread (CO-8, CH-73 to CH-92): pure state, no database.

The state lives in the run's data under ``coach``. Teach and Ask beats drop their lines, pictures and cards into one
thread the learner can scroll back through (CH-73); a moment shows on its own. Only a card's Done moves an Ask beat on
(CH-79); answering never does. A card that comes down again (filled from the chat, changed in the gallery, or asked
for) is a new item at the end of the thread, so it becomes the latest in the gallery (CH-81, CH-82, CH-91, CH-92).
"""

from __future__ import annotations

from copy import deepcopy

from fastapi import HTTPException

STATE_KEY = "coach"
RESULT_KEY = "coach_result"
MAX_THREAD = 400
MAX_TEXT = 1000


def _fail(message: str, status: int = 422):
    raise HTTPException(status_code=status, detail=message)


def _beats(script: dict) -> list[dict]:
    return script.get("beats") or []


def beat_by_id(script: dict, beat_id: str | None) -> tuple[int, dict] | None:
    for index, beat in enumerate(_beats(script)):
        if beat.get("id") == beat_id:
            return index, beat
    return None


def current(script: dict, state: dict) -> dict | None:
    beats = _beats(script)
    return None if state.get("finished") or state.get("at", 0) >= len(beats) else beats[state["at"]]


def push(state: dict, **item) -> dict:
    """Add an item to the end of the thread."""
    state["seq"] = state.get("seq", 0) + 1
    state["thread"] = [*state.get("thread", []), {"id": f"t{state['seq']}", **item}][-MAX_THREAD:]
    return state


def _said(state: dict, lines: list[str], face: str | None = None) -> None:
    for line in lines or []:
        if line.strip():
            push(state, kind="coach", text=line, **({"face": face} if face else {}))


def enter(script: dict, state: dict, index: int) -> dict:
    """Bring in a beat: a moment shows on its own; a Teach or Ask beat drops its lines and card into the thread."""
    beats = _beats(script)
    if index >= len(beats):
        state.update(at=len(beats), finished=True)
        return state
    state.update(at=index, finished=False)
    beat = beats[index]
    if beat["kind"] == "teach":
        _said(state, beat.get("lines"))
        if beat.get("media"):
            push(state, kind="media", beat_id=beat["id"])
        _said(state, beat.get("lines_after"))
    elif beat["kind"] == "ask":
        _said(state, beat.get("lines"))
        push(state, kind="card", beat_id=beat["id"])
    return state


def fresh(script: dict) -> dict:
    return enter(script, {"at": 0, "thread": [], "answers": {}, "finished": False, "seq": 0, "asked_again": []}, 0)


def shown(state: dict, beat_id: str) -> bool:
    """Whether a beat's card or picture has come into the thread: only those can be answered, changed or shown again."""
    return any(item.get("beat_id") == beat_id for item in state.get("thread", []))


# Answers ----------------------------------------------------------------------------------------------------------

def _short(value, limit: int = 80) -> str:
    if not isinstance(value, str) or not value.strip() or len(value) > limit:
        _fail("That answer doesn't fit this card")
    return value.strip()


def _allowed(card: dict, value: str) -> str:
    value = _short(value)
    if value in card.get("choices", []) or card.get("own_options"):
        return value
    _fail("That answer isn't one of the card's choices")


def clean_answer(card: dict, value):
    """The answer as kept, or 422: each card type takes its own kind of answer."""
    kind = card.get("type")
    if kind == "pick_one":
        return _allowed(card, value)
    if kind == "pick_some":
        if not isinstance(value, list) or len(value) > 12:
            _fail("That answer doesn't fit this card")
        picks = list(dict.fromkeys(_allowed(card, item) for item in value))
        if card.get("max_picks") and len(picks) > card["max_picks"]:
            _fail(f"Pick up to {card['max_picks']}")
        return picks
    if kind == "sort":
        if not isinstance(value, list) or sorted(value) != sorted(card.get("choices", [])):
            _fail("Put every choice in order")
        return value
    if kind == "scale":
        steps = (card.get("scale") or {}).get("steps") or 5
        if isinstance(value, bool) or not isinstance(value, int) or not 1 <= value <= steps:
            _fail(f"Pick a number from 1 to {steps}")
        return value
    if kind in ("match", "blanks"):
        options = [pair["right"] for pair in card.get("pairs", [])] if kind == "match" else card.get("words", [])
        slots = len(card.get("pairs", [])) if kind == "match" else max(0, card.get("sentence", "").count("___"))
        if not isinstance(value, dict) or len(value) > slots:
            _fail("That answer doesn't fit this card")
        # A blank also takes a word the learner types (CH-18); a pair only matches the card's own.
        allowed = {"choices": options, "own_options": kind == "blanks"}
        return {_short(key): _allowed(allowed, item) for key, item in value.items() if item}
    if kind == "picture":
        if not isinstance(value, str) or not value.startswith(("/", "https://")) or len(value) > 2000:
            _fail("Add a picture")
        return value
    if not isinstance(value, str) or not value.strip() or len(value) > MAX_TEXT:
        _fail("Answer in a few words")
    return value.strip()


def clean_comment(card: dict, text) -> str:
    if card.get("type") != "scale" or not (card.get("comment") or "").strip():
        _fail("This card doesn't ask why")
    if not isinstance(text, str) or len(text) > 300:
        _fail("Keep it short")
    return text.strip()


def answered(card: dict, value) -> bool:
    if card.get("type") == "sort":
        return True
    return value not in (None, "", [], {})


# Moving on --------------------------------------------------------------------------------------------------------

def answer(script: dict, state: dict, beat_id: str, value, comment=None) -> dict:
    """Answer a card that's in the thread. It doesn't move on by itself (CH-79)."""
    found = beat_by_id(script, beat_id)
    if not found or found[1]["kind"] != "ask" or not shown(state, beat_id):
        _fail("That card isn't in this chat")
    card = found[1]["card"]
    if value is not None:
        state.setdefault("answers", {})[beat_id] = clean_answer(card, value)
    if comment is not None:
        state.setdefault("answers", {})[f"{beat_id}:comment"] = clean_comment(card, comment)
    return state


def done(script: dict, state: dict, beat_id: str) -> tuple[dict, bool]:
    """A card's Done. On the live card it moves on (CH-79); on a card changed from the gallery it brings the card
    down to the end of the thread marked Updated (CH-91). Returns the state and whether it was a change."""
    beat = current(script, state)
    found = beat_by_id(script, beat_id)
    if not found or found[1]["kind"] != "ask" or not shown(state, beat_id):
        _fail("That card isn't in this chat")
    card = found[1]["card"]
    if not answered(card, state.get("answers", {}).get(beat_id)):
        _fail("Answer the card first")
    if beat and beat["id"] == beat_id:
        _said(state, beat.get("lines_after"))
        return enter(script, state, state["at"] + 1), False
    push(state, kind="card", beat_id=beat_id, mark="updated")
    return state, True


def next_beat(script: dict, state: dict, said: str | None = None) -> dict:
    """A moment's button or a quick reply that moves on: the next beat. A card waits for its own Done."""
    beat = current(script, state)
    if beat is None:
        _fail("This activity is finished")
    if beat["kind"] == "ask":
        _fail("Finish the card first")
    if said:
        push(state, kind="learner", text=_short(said, 200))
    return enter(script, state, state["at"] + 1)


def show_again(script: dict, state: dict, beat_id: str) -> dict:
    """Bring a card or picture back down to the end of the thread (CH-92)."""
    found = beat_by_id(script, beat_id)
    if not found or not shown(state, beat_id):
        _fail("That card isn't in this chat")
    kind = "media" if found[1]["kind"] == "teach" else "card"
    return push(state, kind=kind, beat_id=beat_id)


def progress(script: dict, state: dict) -> float:
    """The progress bar counts only the card beats (CH-74)."""
    beats = _beats(script)
    cards = [beat for beat in beats if beat["kind"] == "ask"]
    if not cards:
        return 1.0 if state.get("finished") else 0.0
    passed = len([beat for beat in beats[: state.get("at", 0)] if beat["kind"] == "ask"])
    return min(1.0, (len(cards) if state.get("finished") else passed) / len(cards))


# What learners see -------------------------------------------------------------------------------------------------

def learner_script(script: dict) -> dict:
    """The script without what only Coach reads: the brief and each beat's background (CH-84)."""
    clean = deepcopy(script)
    clean.pop("coach", None)
    for beat in clean.get("beats", []):
        beat.pop("background", None)
    return clean
