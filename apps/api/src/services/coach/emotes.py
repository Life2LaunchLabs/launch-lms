"""Coach's face for each reply (CH-52).

Coach picks one face per reply with a tag at the front of its text; the app picks thinking, oops, proud and hello
itself at fixed moments, so a tag naming one of those is dropped.
"""

import re
from dataclasses import replace

REPLY_EMOTES = ("idle", "talk", "curious", "cheer")
EMOTE_RULES = ("Begin every reply with the face that fits it, as [face:talk], [face:curious] (you are asking the learner something), "
               "[face:cheer] (the learner did something or shared good news) or [face:idle]. The tag is hidden from the learner.")
_FACE_TAG = re.compile(r"^\s*\[face:\s*([a-z]+)\s*\]\s*", re.IGNORECASE)


def split_reply_emote(text: str) -> tuple[str, str | None]:
    """Take Coach's face tag off the front of a reply. A face Coach may not pick is dropped."""
    match = _FACE_TAG.match(text or "")
    if not match:
        return text, None
    emote = match.group(1).lower()
    return text[match.end():], emote if emote in REPLY_EMOTES else None


def with_reply_emote(result, bound):
    """The advisor's result with the face tag taken off its text (then bounded) and kept as its emote."""
    text, emote = split_reply_emote(result.text)
    return replace(result, text=bound(text), emote=emote or result.emote)
