"""What a finished coach activity made and where it went (CH-16), and the learner's answers for staff (CH-19).

Finishing keeps the result card's answers in the learner's "What I'm like" as one result of this activity (doing it
again updates that one), and, when the activity's step names a portfolio outcome, adds a project or experience made
from them too. Neither asks the learner for anything more. What went where is kept on the result under ``went``.

Staff who can view the goal see each beat's question and answer, what the learner asked Coach on the side, and
what the activity made, in the order it happened.
"""

from __future__ import annotations

import re
from datetime import date

from sqlmodel import Session

from src.db.portfolio import ProjectItemCreate, TimelineEntryCreate
from src.db.portfolio_records import ResultWrite
from src.db.users import PublicUser
from src.services import portfolio, portfolio_results
from src.services.coach import activity_script

SOURCE = "coach_activity"
KIND_LABELS = {
    "pick_one": "Pick one", "pick_some": "Pick some", "sort": "Put in order", "scale": "Scale", "match": "Match pairs",
    "blanks": "Fill in the blanks", "picture": "Pick a picture", "own_words": "Typed", "comment": "Typed",
}


def _ask_beats(script: dict) -> dict[str, dict]:
    return {beat["id"]: beat for beat in script.get("beats") or [] if beat.get("kind") == "ask"}


def _fill(sentence: str, words: list[str]) -> str:
    parts = sentence.split("___")
    out = parts[0]
    for index, part in enumerate(parts[1:]):
        out += (words[index] if index < len(words) and words[index] else "___") + part
    return " ".join(out.split())


def answer_items(card: dict, value) -> list[str]:
    """An answer as the short pieces it's shown in: each pick, each pair, the filled sentence, the rating or the words."""
    if value in (None, "", [], {}):
        return []
    kind = (card or {}).get("type")
    if kind == "match" and isinstance(value, dict):
        return [f"{left} → {right}" for left, right in value.items() if right]
    if kind == "blanks" and isinstance(value, dict):
        # The web keys blanks "Blank 1", "Blank 2"...: put them back in the sentence's order.
        slots = sorted(value, key=lambda key: int(match.group()) if (match := re.search(r"\d+", key)) else 0)
        return [_fill(card.get("sentence") or "", [str(value[key]) for key in slots])]
    if kind == "scale":
        steps = ((card or {}).get("scale") or {}).get("steps") or 5
        return [f"{value} of {steps}"]
    if isinstance(value, list):
        return [str(item) for item in value if str(item).strip()]
    if isinstance(value, dict):
        return [f"{key}: {item}" for key, item in value.items() if item]
    return [str(value)]


def _answer(script: dict, answers: dict, answer_id: str) -> list[str]:
    beat_id, _, comment = answer_id.partition(":")
    value = answers.get(answer_id) if comment else answers.get(beat_id)
    if comment:
        return [str(value)] if value else []
    return answer_items((_ask_beats(script).get(beat_id) or {}).get("card") or {}, value)


def made(script: dict, answers: dict) -> list[dict]:
    """The result card's sections with what the learner answered, leaving out any they didn't answer."""
    sections = []
    for section in (script.get("result") or {}).get("sections") or []:
        items = _answer(script, answers, section["answer"])
        # A rating or the learner's words read on their own only with the section's label ("Life after school: 4 of 5").
        if items and section.get("look") != "chips" and section.get("label"):
            items = [f"{section['label']}: {item}" for item in items]
        if items:
            sections.append({"label": section.get("label") or "", "items": items})
    return sections


def _summary(sections: list[dict]) -> str:
    text = " · ".join(item for section in sections for item in section["items"])
    return text if len(text) <= 300 else text[:299].rstrip() + "…"


def _labelled(section: dict) -> bool:
    """The section's items already start with its label, as ``made`` writes a rating or the learner's words."""
    label = section["label"]
    return bool(label) and all(item.startswith(f"{label}: ") for item in section["items"])


def _writeup(sections: list[dict]) -> str:
    """The portfolio item's text: one line per section, with the label once (DEV-332)."""
    return "\n".join(f"{section['label']}: {', '.join(section['items'])}" if section["label"] and not _labelled(section) else ", ".join(section["items"])
                     for section in sections)


def keep(db: Session, learner: PublicUser, step, activity, script: dict, answers: dict) -> list[dict]:
    """Put what the activity made where it goes (CH-16). Returns where it went; nothing when nothing was made."""
    sections = made(script, answers)
    if not sections:
        return []
    title = ((script.get("result") or {}).get("title") or "").strip() or activity.title
    items = [item for section in sections for item in section["items"]][:12]
    portfolio_results.record_result(learner, ResultWrite(kind="other", name=title[:160], summary=_summary(sections), data={"sections": sections}),
                                    SOURCE, activity.activity_uuid, db)
    went = [{"where": "what_im_like", "title": title, "items": items}]
    outcome = ((step.config or {}).get("outcome") or {}).get("kind")
    key = f"{SOURCE}:{step.step_uuid}"  # Doing it again finds the one it made the first time.
    if outcome == "project":
        portfolio.create_project(ProjectItemCreate(title=title, blocks=[{"block_type": "text", "data": {"text": _writeup(sections)}}], idempotency_key=key), learner, db)
        went.append({"where": "project", "title": title, "items": []})
    elif outcome == "experience":
        portfolio.create_timeline(TimelineEntryCreate(title=title, summary=_writeup(sections), start_date=date.today().isoformat(), idempotency_key=key), learner, db)
        went.append({"where": "experience", "title": title, "items": []})
    return went


def _side_questions(state: dict) -> dict[str | None, list[dict]]:
    """What the learner asked Coach on the side, by the beat that was on screen when they asked."""
    asked: dict[str | None, list[dict]] = {}
    items = state.get("thread") or []
    on: str | None = None
    for index, item in enumerate(items):
        if item.get("beat_id"):
            on = item["beat_id"]
        reply = items[index + 1] if index + 1 < len(items) else None
        if item.get("kind") == "learner" and reply and reply.get("kind") == "coach" and reply.get("more"):
            asked.setdefault(on, []).append({"asked": item.get("text") or "", "reply": reply.get("text") or ""})
    return asked


def answers_view(script: dict, state: dict | None, result: dict | None) -> dict:
    """The learner's answers for staff (CH-19): a row per question in script order, side questions after the beat
    they came up in, and where the result went."""
    answers = (result or {}).get("answers") or (state or {}).get("answers") or {}
    side = _side_questions(state or {})
    rows: list[dict] = [{"kind": "side", **question} for question in side.get(None, [])]
    number = 0
    for row in activity_script._answer_rows(script.get("beats") or []):
        beat_id = row["beat_id"].partition(":")[0]
        if ":" not in row["beat_id"]:
            number += 1
        card = (_ask_beats(script).get(beat_id) or {}).get("card") or {}
        items = _answer(script, answers, row["beat_id"])
        extra = None
        if row["type"] == "match" and isinstance(answers.get(beat_id), dict):
            extra = f"{len(items)} of {len(card.get('pairs') or [])} paired"
        rows.append({"kind": "answer", "number": number, "answer_type": row["type"], "type": KIND_LABELS.get(row["type"] or "", ""), "question": row["question"],
                     "sentence": card.get("sentence") if row["type"] == "blanks" else None, "items": items, "note": extra,
                     "picks": card.get("max_picks") if row["type"] == "pick_some" else None})
        if ":" not in row["beat_id"]:
            rows.extend({"kind": "side", **question} for question in side.get(beat_id, []))
    return {"rows": rows, "went": (result or {}).get("went") or [], "made_on": (result or {}).get("made_on")}
