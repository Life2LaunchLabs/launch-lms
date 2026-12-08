"""Questions the threshold brings to Analysis: what the current phase is still missing (TR-08) and questions the
learner might not think to ask (TR-09), written from the phase, the kind of change and the options on the map."""

from __future__ import annotations

MAX_SUGGESTED = 3


def _title(phase: dict) -> str:
    return (phase.get("title") or "this phase").strip()


def from_phase(phase: dict) -> list[dict]:
    """TR-08: one question for each thing the phase is missing that the threshold needs. Filling in the phase answers
    it, so it drops off; nothing else waits on it."""
    title = _title(phase)
    asks: list[dict] = []
    if not phase.get("lines"):
        asks.append({"key": "budget", "text": f"What does {title} cost me each month?"})
    if not phase.get("living") and not phase.get("household"):
        asks.append({"key": "living", "text": f"Who do I live with during {title}?"})
    if not phase.get("place"):
        asks.append({"key": "place", "text": f"Where do I live during {title}?"})
    if not phase.get("activities"):
        asks.append({"key": "activities", "text": f"What do I spend my days doing in {title}?"})
    return asks


def _kinds(phase: dict) -> set[str]:
    return {a.get("kind") for a in phase.get("activities") or [] if a.get("kind")}


def suggested(phase: dict, options: list[dict], asked: list[str]) -> list[dict]:
    """TR-09: a few questions from what changes, newest kind of change first, leaving out ones already asked."""
    now = _kinds(phase)
    ideas: list[tuple[str, str]] = []
    for option in options:
        kinds = _kinds(option)
        name = (option.get("title") or "that option").strip()
        if "learning" in kinds:
            ideas.append(("pay_school", f"How would I pay for {name}?"))
            ideas.append(("get_in", f"What does it take to get into {name}?"))
        if "working" in kinds and "working" not in now:
            ideas.append(("first_pay", f"What would my first year of {name} pay?"))
        if option.get("place") and option.get("place") != phase.get("place"):
            label = option.get("place_label") or "a new place"
            ideas.append(("rent", f"What does it cost to live in {label}?"))
        if option.get("living") and option.get("living") != phase.get("living"):
            ideas.append(("roommates", f"Who would I live with in {name}?"))
    if len(options) >= 2:
        ideas.append(("try_first", "Can I try any of these out before I choose?"))
    ideas.append(("miss", f"What will I miss about {_title(phase)}, and how do I keep it?"))
    ideas.append(("ask_who", "Who has made this move before, and could I ask them about it?"))
    seen = {text.strip().lower() for text in asked}
    picked: list[dict] = []
    for key, text in ideas:
        if text.lower() not in seen and key not in {p["key"] for p in picked}:
            picked.append({"key": key, "text": text})
        if len(picked) == MAX_SUGGESTED:
            break
    return picked
