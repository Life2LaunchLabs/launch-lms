"""Turning what the learner said in the chat into an answer on a pick or scale card (CH-81).

Coach's fill is checked here, never trusted, but it is read generously: a model may send one pick as a string, a list
as "a, b and c", a choice in other capitals, or nothing at all while the learner plainly named a choice. Picks that
match the card's choices become those choices; anything else goes on the card as the learner's own option only when
the builder lets learners add their own, and is dropped otherwise. A pick-any card adds to what is already picked.
"""

from __future__ import annotations

import re

OWN_OPTION_LIMIT = 80


def _items(fill) -> list[str]:
    if isinstance(fill, str):
        return [fill]
    if isinstance(fill, (list, tuple)):
        return [item for item in fill if isinstance(item, str)]
    if isinstance(fill, dict):
        return _items(next((fill[key] for key in ("picks", "choices", "value", "answer") if key in fill), []))
    return []


def _split(item: str, choices: list[str]) -> list[str]:
    """'Cutting metal, welding pipes' as two picks, unless the whole text is one of the choices."""
    if any(item.strip().casefold() == choice.casefold() for choice in choices):
        return [item]
    return [part for part in re.split(r"\s*(?:,|;|\band\b|&)\s*", item) if part.strip()]


def _own(text: str) -> str | None:
    text = re.sub(r"\s+", " ", text).strip(" .!?\"'“”")
    if not text or len(text) > OWN_OPTION_LIMIT:
        return None
    return text[0].upper() + text[1:]


def _match(text: str, choices: list[str], own_options: bool) -> str | None:
    folded = text.strip().casefold()
    for choice in choices:
        if choice.casefold() == folded:
            return choice
    return _own(text) if own_options else None


def named_in(message: str, choices: list[str]) -> list[str]:
    """The choices the learner's message names word for word, in the card's order."""
    folded = f" {re.sub(r'[^0-9a-z]+', ' ', (message or '').casefold())} "
    return [choice for choice in choices if f" {re.sub(r'[^0-9a-z]+', ' ', choice.casefold()).strip()} " in folded]


def pick_fill(card: dict, fill, message: str, current) -> object:
    """The answer to put on a pick or scale card from this chat turn, or None when nothing fits."""
    kind = card.get("type")
    choices = [choice for choice in card.get("choices") or [] if isinstance(choice, str)]
    own_options = bool(card.get("own_options"))
    if kind == "scale":
        steps = (card.get("scale") or {}).get("steps") or 5
        value = fill if isinstance(fill, int) and not isinstance(fill, bool) else None
        if isinstance(fill, str) and fill.strip().isdigit():
            value = int(fill.strip())
        if isinstance(fill, float) and fill.is_integer():
            value = int(fill)
        return value if value is not None and 1 <= value <= steps else None
    if kind not in ("pick_one", "pick_some"):
        return None
    picks: list[str] = []
    for item in _items(fill):
        for part in _split(item, choices) if kind == "pick_some" else [item]:
            match = _match(part, choices, own_options)
            if match and match not in picks:
                picks.append(match)
    # The learner named a choice outright: it goes on the card even when Coach's fill missed it.
    for choice in named_in(message, choices):
        if choice not in picks:
            picks.append(choice)
    if kind == "pick_one":
        return picks[0] if len(picks) == 1 or (picks and _items(fill)) else None
    earlier = [item for item in current if isinstance(item, str)] if isinstance(current, list) else []
    merged = list(dict.fromkeys([*earlier, *picks]))
    if card.get("max_picks") and len(merged) > card["max_picks"]:
        # Over the limit, what they just said wins over what was picked before.
        merged = list(dict.fromkeys([*picks, *earlier]))[: card["max_picks"]]
    return merged if picks else None
