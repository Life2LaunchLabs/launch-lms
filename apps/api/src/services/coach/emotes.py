"""Coach's face for each reply (CH-52), and the follow-ups under it (CH-32).

Coach picks one face per reply with a tag at the front of its text; the app picks thinking, oops, proud and hello
itself at fixed moments, so a tag naming one of those is dropped. Coach may end a reply with up to three
follow-ups, each on its own line as a tag; the learner taps one instead of typing it.
"""

import re
from dataclasses import replace

REPLY_EMOTES = ("idle", "talk", "curious", "cheer")
MAX_FOLLOW_UPS = 3
# When Coach picks each reply face; an agent can reword them (DEV-381, the sandbox's Face section).
FACE_RULES = {
    "idle": "Most replies. The resting face.",
    "talk": "Explaining or giving an example.",
    "curious": "You are asking the learner something.",
    "cheer": "The learner did something or shared good news.",
}


def face_rules(saved: dict | None) -> dict[str, str]:
    """Each reply face's rule: the agent's own wording where it has one, else the default."""
    saved = saved or {}
    return {face: " ".join(str(saved.get(face) or "").split()) or text for face, text in FACE_RULES.items()}


def emote_rules(saved: dict | None = None) -> str:
    """The reply rules about faces and follow-ups, with the agent's face rules."""
    faces = "; ".join(f"[face:{face}] when: {text}" for face, text in face_rules(saved).items())
    return ("Begin every reply with the one face that fits it: " + faces + " The tag is hidden from the learner. "
            "Answer in a few short sentences about what the learner is looking at. Then add up to three follow-ups the learner "
            "might want to say next, each on its own line as [follow-up: Show me an example], in the learner's voice, under "
            "40 characters, and only ones that fit. They show as buttons, not text.")


EMOTE_RULES = emote_rules()
_FACE_TAG = re.compile(r"^\s*\[face:\s*([a-z]+)\s*\]\s*", re.IGNORECASE)
_FOLLOW_UP_TAG = re.compile(r"^[ \t]*\[follow-?up:\s*([^\]\n]{1,120})\][ \t]*$", re.IGNORECASE | re.MULTILINE)


def split_reply_emote(text: str) -> tuple[str, str | None]:
    """Take Coach's face tag off the front of a reply. A face Coach may not pick is dropped."""
    match = _FACE_TAG.match(text or "")
    if not match:
        return text, None
    emote = match.group(1).lower()
    return text[match.end():], emote if emote in REPLY_EMOTES else None


def split_follow_ups(text: str) -> tuple[str, tuple[str, ...]]:
    """Take Coach's follow-up tags out of a reply: at most three, no repeats, each short."""
    found: list[str] = []
    for match in _FOLLOW_UP_TAG.finditer(text or ""):
        label = " ".join(match.group(1).split())[:60].strip()
        if label and label.casefold() not in {item.casefold() for item in found}:
            found.append(label)
    stripped = _FOLLOW_UP_TAG.sub("", text or "").rstrip()
    return stripped, tuple(found[:MAX_FOLLOW_UPS])


def with_reply_emote(result, bound):
    """The advisor's result with its face tag and follow-ups taken off its text (then bounded) and kept apart."""
    text, emote = split_reply_emote(result.text)
    text, follow_ups = split_follow_ups(text)
    return replace(result, text=bound(text), emote=emote or result.emote, follow_ups=follow_ups or result.follow_ups)
