"""Coach's face for each reply (CH-52), and the follow-ups under it (CH-32).

Coach picks one face per reply with a tag at the front of its text; the app picks thinking, oops, proud and hello
itself at fixed moments, so a tag naming one of those is dropped. Coach may end a reply with up to three
follow-ups, each on its own line as a tag; the learner taps one instead of typing it.
"""

import re
from dataclasses import replace

REPLY_EMOTES = ("idle", "talk", "curious", "cheer")
MAX_FOLLOW_UPS = 3
EMOTE_RULES = ("Begin every reply with the face that fits it, as [face:talk], [face:curious] (you are asking the learner something), "
               "[face:cheer] (the learner did something or shared good news) or [face:idle]. The tag is hidden from the learner. "
               "Answer in a few short sentences about what the learner is looking at. Then add up to three follow-ups the learner "
               "might want to say next, each on its own line as [follow-up: Show me an example], in the learner's voice, under "
               "40 characters, and only ones that fit. They show as buttons, not text.")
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
