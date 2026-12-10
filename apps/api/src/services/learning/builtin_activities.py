"""Built-in activities as real activities: the pathway profiler, the interest quiz and the picture sort.

Each one is an ordinary multi-page activity on the activity engine, generated here: a page to start, one page per
card or item (the player's progress counts them and Continue and Finish work as on any activity), the follow-up
questions as ordinary choice questions, and a last page showing the result. Nothing runs a flow of its own inside
a page. ``activity.settings.builtin`` names which one it is.

Block ids carry what each answer means (``card_<key>``, ``item_<n>``, ``strengths`` …), so the answers can be
collected from the run's attempts whatever the page order, and handed to the same ``take()`` the portfolio uses
when the run completes (``assessments.take_completed``).

The pathway profiler's tie-breaker is a branch: one page for each pair of pathways, taken when the run's
``pathway_tie`` fact names that pair. What's hard about planning (PN-81) is a private page: its answer is saved to
the learner's private details and never kept on the run (``runtime.submit_response``).
"""

from __future__ import annotations

from hashlib import sha1
from itertools import combinations
from typing import Any

from fastapi import HTTPException
from sqlmodel import Session, select

from src.db.learning import LearningActivity, LearningPage, LearningResponseAttempt, LearningRun
from src.services import interest_quiz, pathway_profiler, picture_sort

BUILTIN = "builtin"
PATHWAY, QUIZ, SORT = "pathway_profiler", "interest_quiz", "picture_sort"
KINDS = (QUIZ, SORT, PATHWAY)
PRIVATE_WORRIES = "planning_worries"  # a page's ``content.private``: answers saved privately, never on the run
TIE_FACT = "pathway_tie"
RESULT_VARIABLE = "assessment.preview"
KEEP_BOTH = "keep_both"
SUPERSEDED = "superseded"  # an older built-in's page with answers on it, kept aside when the activity got its pages

OFF = {"mode": "off", "points": 0}


def key_of(activity: LearningActivity | None) -> str | None:
    found = ((activity.settings if activity else None) or {}).get(BUILTIN)
    return found if found in KINDS else None


# ---- page content -------------------------------------------------------------------------------------------------


def _heading(block_id: str, text: str, size: str = "l") -> dict:
    return {"id": block_id, "type": "heading", "content": {"text": text, "size": size}}


def _text(block_id: str, text: str) -> dict:
    return {"id": block_id, "type": "text", "design": {}, "content": {"node": {"type": "paragraph", "content": [{"type": "text", "text": text}]}}}


def _choice(block_id: str, options: list[dict], style: str, low: int = 1, high: int = 1, label: str = "") -> dict:
    return {"id": block_id, "type": "question", "kind": "multiple_choice", "design": {"style": style}, "scoring": OFF,
            "content": {"label": label, "options": options}, "completion": {"required": low > 0, "min_selections": low, "max_selections": high}}


def _page(key: str, title: str, blocks: list[dict], design: dict | None = None, **content: Any) -> dict:
    return {"key": key, "title": title, "content": {"version": 3, "blocks": blocks, **content}, "design": design or {}}


def _result_page(title: str) -> dict:
    return _page("result", title, [_heading("result_heading", title),
                                   {"id": "result", "type": "portfolio_preview", "content": {"variant": "assessment_result", "bindings": {}}}],
                 action_label="Save to my portfolio")


# One tap on a rating moves on: the page has nothing else to do.
ADVANCE = {"advance_on_answer": True}


def _pathway_pages() -> list[dict]:
    p = pathway_profiler
    scale = [{"id": str(index + 1), "text": label} for index, label in enumerate(p.SCALE)]
    pages = [_page("start", "Find your pathway", [
        _heading("start_heading", "Welcome to your life-launching journey!", "xl"),
        _text("start_line", "Rate 20 activities to find the pathway that fits you: Care, Create, Build or Explore. About 5 minutes."),
        _text("start_private", "Only you see your answers until you share them."),
    ], action_label="Start")]
    for number, card in enumerate(p.deck(), start=1):
        pages.append(_page(f"card_{card['key']}", card["title"], [
            _heading("card_heading", card["title"]),
            _text("card_line", card["line"]),
            _choice(f"card_{card['key']}", scale, "stars", label="How much would you enjoy this?"),
        ], ADVANCE))
    for first, second in combinations(p.PATHWAYS, 2):
        pages.append(_page(f"tiebreak_{first}_{second}", "Which sounds like a better Saturday?", [
            _heading("tiebreak_heading", "Which sounds like a better Saturday?"),
            _text("tiebreak_line", f"{p.PATHWAYS[first]['label']} and {p.PATHWAYS[second]['label']} came out close. Pick the one that sounds more like you."),
            _choice("tiebreak", [{"id": key, "text": p.PATHWAYS[key]["saturday"], "description": p.PATHWAYS[key]["label"]} for key in (first, second)]
                    + [{"id": KEEP_BOTH, "text": "Skip, keep both", "description": "Your result names both"}], "cards"),
        ], ADVANCE))
    pages.append(_page("strengths", "What are you naturally good at?", [
        _heading("strengths_heading", "What are you naturally good at?"),
        _text("strengths_line", f"Pick up to {p.MAX_STRENGTHS}. They go on your portfolio as strengths."),
        _choice("strengths", [{"id": key, "text": label} for key, label in p.STRENGTHS.items()] + [{"id": p.UNSURE, "text": "Still figuring it out"}],
                "pills", 1, p.MAX_STRENGTHS),
    ]))
    pages.append(_page("causes", "Which global goals matter most to you?", [
        _heading("causes_heading", "Which global goals matter most to you?"),
        _text("causes_line", f"Pick 1 to {p.MAX_CAUSES}. They go on your portfolio as causes you care about."),
        _choice("causes", [{"id": key, "text": p.CAUSE_TITLES[key], "description": label} for key, label in p.CAUSES.items()], "cards", 1, p.MAX_CAUSES),
    ]))
    pages.append(_page("worries", "What's hard about planning your future?", [
        _heading("worries_heading", "What's hard about planning your future?"),
        _text("worries_private", "Only you and Coach see this. It's never on your portfolio or shown to staff."),
        _choice("worries", [{"id": key, "text": label} for key, label in p.WORRIES.items()], "pills", 0, len(p.WORRIES), label="Tap all that fit, or type your own."),
        {"id": "worries_other", "type": "question", "kind": "text_input", "design": {}, "scoring": OFF,
         "content": {"hide_prompt": True, "inputs": [{"id": "other", "label": "Something else", "variant": "single_line"}]},
         "completion": {"inputs": {"other": {"required": False, "max_words": 40}}}},
    ], private=PRIVATE_WORRIES))
    pages.append(_result_page("Your pathway"))
    return pages


def _quiz_pages() -> list[dict]:
    q = interest_quiz
    scale = [{"id": str(value), "text": label, "icon": QUIZ_FACES[value]} for value, label in enumerate(q.ANSWERS)]
    pages = [_page("start", "Interest quiz", [
        _heading("start_heading", "What kind of work sounds good to you?", "xl"),
        _text("start_line", f"Read {len(q.ITEMS)} work activities and say how much you'd like doing each one. Don't think about pay or school: just whether you'd enjoy it. About 5 minutes."),
        _text("start_credit", q.CREDIT),
    ], action_label="Start")]
    for number, (_, text) in enumerate(q.ITEMS, start=1):
        pages.append(_page(f"item_{number}", text, [
            _heading("item_heading", text),
            _choice(f"item_{number}", scale, "scale", label="How would you feel doing this?"),
        ], ADVANCE))
    pages.append(_result_page("Your interests"))
    return pages


FACES = ["🙁", "🤷", "😍"]  # as the picture sort on the portfolio
QUIZ_FACES = ["😖", "🙁", "🤷", "🙂", "😍"]


def _sort_pages() -> list[dict]:
    s = picture_sort
    deck = s.deck()
    answers = [{"id": str(value), "text": label, "icon": FACES[value]} for value, label in enumerate(s.ANSWERS)]
    pages = [_page("start", "Picture sort", [
        _heading("start_heading", "Would you like doing this?", "xl"),
        _text("start_line", f"Look at {len(deck['cards'])} pictures of people at work. For each one, tap a face: no, not sure or yes."),
    ], action_label="Start")]
    for card in deck["cards"]:
        blocks = [_heading("card_heading", card["text"], "m")]
        if card["photo"]:
            credit = card["credit"] or {}
            blocks.append({"id": "card_photo", "type": "image", "design": {"height": 190, "fit": "cover"}, "content": {"src": card["photo"], "alt": card["alt"]}})
            blocks.append({"id": "card_credit", "type": "text", "design": {}, "content": {"node": {"type": "paragraph", "content": [
                {"type": "text", "text": f"Photo: {credit.get('author', '')} ({credit.get('license', '')})",
                 **({"marks": [{"type": "link", "attrs": {"href": credit["url"]}}]} if credit.get("url") else {})}]}}})
        blocks.append(_choice(f"card_{card['key']}", answers, "scale"))
        pages.append(_page(f"card_{card['key']}", card["text"], blocks, ADVANCE))
    pages.append(_result_page("Your interests"))
    return pages


BUILDERS = {PATHWAY: _pathway_pages, QUIZ: _quiz_pages, SORT: _sort_pages}
TITLES = {PATHWAY: "Pathway profiler", QUIZ: "Interest quiz", SORT: "Picture sort"}


def pages(key: str) -> list[dict]:
    if key not in BUILDERS:
        raise HTTPException(status_code=422, detail=f"Unknown built-in activity: {key}")
    return BUILDERS[key]()


def sequence(key: str, uuids: dict[str, str]) -> dict:
    """The pages in order; the profiler's tie-breakers are a branch on the ``pathway_tie`` fact."""
    items: list[dict] = []
    ties: list[dict] = []
    for spec in pages(key):
        page_key = spec["key"]
        if page_key.startswith("tiebreak_"):
            pair = "+".join(page_key.split("_")[1:])
            ties.append({"id": f"tie_{pair.replace('+', '_')}", "label": pair, "pages": [uuids[page_key]],
                         "rule": {"op": "eq", "left": {"source": "fact", "key": TIE_FACT}, "right": pair}})
            continue
        if ties:
            items.append({"type": "branch", "id": "tiebreak", "label": "Close call", "paths": [*ties, {"id": "no_tie", "label": "Not close", "pages": []}]})
            ties = []
        items.append({"type": "page", "page_uuid": uuids[page_key]})
    return {"version": 1, "items": items}


def build(db: Session, activity: LearningActivity, key: str, now: str) -> None:
    """Give a new activity the built-in's pages and sequence."""
    from uuid import uuid4

    from src.db.learning import LearningPageType

    uuids: dict[str, str] = {}
    for order, spec in enumerate(pages(key), start=1):
        page_uuid = f"learning_page_{uuid4()}"
        uuids[spec["key"]] = page_uuid
        db.add(LearningPage(activity_id=activity.id or 0, org_id=activity.org_id, page_uuid=page_uuid, page_type=LearningPageType.STANDARD,
                            title=spec["title"], order=order, required=True, content=spec["content"], design=spec["design"],
                            creation_date=now, update_date=now))
    activity.settings = {**(activity.settings or {}), BUILTIN: key, "sequence": sequence(key, uuids), "design": {"progress": "line"}}
    db.add(activity)
    db.flush()


# ---- answers ------------------------------------------------------------------------------------------------------


def _picked(sub: dict | None) -> list[str]:
    return [str(value) for value in ((sub or {}).get("option_ids") or [])]


def block_results(db: Session, run: LearningRun) -> tuple[dict[str, dict], list[str]]:
    """Each question block's latest result in the run, by block id, and the attempts they came from."""
    page_ids = {page.id: page for page in db.exec(select(LearningPage).where(LearningPage.activity_id == run.activity_id)).all()}
    attempts = db.exec(select(LearningResponseAttempt).where(LearningResponseAttempt.run_id == run.id)
                       .order_by(LearningResponseAttempt.submitted_at.asc(), LearningResponseAttempt.id.asc())).all()  # type: ignore[attr-defined, union-attr]
    found: dict[str, dict] = {}
    used: dict[int, str] = {}
    for attempt in attempts:
        if attempt.page_id not in page_ids:
            continue
        for block_id, sub in ((attempt.result or {}).get("questions") or {}).items():
            if isinstance(sub, dict):
                found[str(block_id)] = sub
        used[attempt.page_id] = attempt.attempt_uuid
    return found, sorted(used.values())


def results_from_context(answers: dict) -> dict[str, dict]:
    """The same, from a run's flow context (``answers[page_uuid].result``)."""
    found: dict[str, dict] = {}
    for item in (answers or {}).values():
        for block_id, sub in (((item or {}).get("result") or {}).get("questions") or {}).items():
            if isinstance(sub, dict):
                found[str(block_id)] = sub
    return found


def _ratings(found: dict[str, dict]) -> dict[str, int]:
    ratings = {}
    for card in pathway_profiler.CARDS:
        picked = _picked(found.get(f"card_{card['key']}"))
        if picked and picked[0].isdigit():
            ratings[card["key"]] = int(picked[0])
    return ratings


def tie(found: dict[str, dict]) -> str:
    """The two closest pathways (``care+create``) when every card is rated and they need the tie-breaker, else ""."""
    ratings = _ratings(found)
    if len(ratings) != len(pathway_profiler.CARDS):
        return ""
    totals = pathway_profiler.scores(ratings)
    if not pathway_profiler.needs_tiebreak(totals):
        return ""
    top_two = set(pathway_profiler.ranked(totals)[:2])
    return "+".join(key for key in pathway_profiler.PATHWAYS if key in top_two)


def collect(key: str, found: dict[str, dict]) -> Any:
    """The answers as the portfolio's ``take()`` wants them; raises 422 when something isn't answered."""
    if key == PATHWAY:
        ratings = _ratings(found)
        if len(ratings) != len(pathway_profiler.CARDS):
            raise HTTPException(status_code=422, detail=f"Rate all {len(pathway_profiler.CARDS)} cards")
        pair = tie(found)
        picked = (_picked(found.get("tiebreak")) or [None])[0]
        strengths = _picked(found.get("strengths"))
        if pathway_profiler.UNSURE in strengths and len(strengths) > 1:
            strengths = [item for item in strengths if item != pathway_profiler.UNSURE]
        return {"ratings": ratings, "tiebreak": picked if pair and picked in pair.split("+") else None,
                "strengths": strengths, "causes": _picked(found.get("causes"))}
    if key == QUIZ:
        values = [(_picked(found.get(f"item_{number}")) or [""])[0] for number in range(1, len(interest_quiz.ITEMS) + 1)]
        if not all(value.isdigit() for value in values):
            raise HTTPException(status_code=422, detail=f"Answer all {len(interest_quiz.ITEMS)} questions")
        return [int(value) for value in values]
    if key == SORT:
        answers = {}
        for card in picture_sort.deck()["cards"]:
            value = (_picked(found.get(f"card_{card['key']}")) or [""])[0]
            if not value.isdigit():
                raise HTTPException(status_code=422, detail="Answer every card")
            answers[card["key"]] = int(value)
        return answers
    raise HTTPException(status_code=422, detail=f"Unknown built-in activity: {key}")


def preview(key: str, found: dict[str, dict]) -> dict | None:
    """What the result page shows before it's saved: the same scoring the portfolio uses. None until it's all answered."""
    try:
        return _preview(key, collect(key, found))
    except HTTPException:
        return None


def _preview(key: str, answers: Any) -> dict:
    """The result card as the portfolio will show it once saved: built by the same code that saves it."""
    if key == PATHWAY:
        payload, source = pathway_profiler.result_write(answers)[0], pathway_profiler.SOURCE
    elif key == QUIZ:
        payload, source = interest_quiz.result_write(answers), interest_quiz.SOURCE
    else:
        payload, source = picture_sort.result_write(answers), picture_sort.SOURCE
    data = {name: value for name, value in (payload.data or {}).items() if name != "answers"}
    return {"kind": payload.kind, "result": {**payload.model_dump(), "data": data, "source": source}}


def worries_from(answer: dict) -> dict:
    """A private worries page's answer as ``pathway_profiler.save_worries`` takes it."""
    questions = (answer or {}).get("questions") or {}
    picked = [str(value) for value in ((questions.get("worries") or {}).get("option_ids") or [])]
    typed = questions.get("worries_other") or {}
    other = ((typed.get("inputs") or {}).get("other")) or typed.get("text")
    other = other.get("text") if isinstance(other, dict) else other
    return {"picked": picked, "other": str(other or "")}


def receipt(attempt_uuids: list[str]) -> str:
    return sha1("|".join(attempt_uuids).encode()).hexdigest()


def upgrade_older(db: Session) -> int:
    """Rebuild built-in activities made before they were real activities (one page holding an ``assessment`` block)
    as their pages and sequence (DEV-354): working copies and the copies published versions froze, so a learner who
    already has a starter plan plays the profiler as its own activity too. Built-in pages are generated, never
    authored, so a frozen copy taking the new pages loses nothing anyone wrote.

    Answers already given on the old page stay: that page moves to an activity of its own (``settings.superseded``
    names the one it came from) instead of being deleted, and runs keep their place in the rebuilt activity. The old
    page only ever saved everything at once on its last tap, so no run has half its answers there."""
    from datetime import datetime, timezone
    from uuid import uuid4

    from src.services.learning import assessments

    upgraded = 0
    for activity in db.exec(select(LearningActivity)).all():
        if key_of(activity) or (activity.settings or {}).get(SUPERSEDED):
            continue
        old = list(db.exec(select(LearningPage).where(LearningPage.activity_id == activity.id)).all())
        blocks = [block for page in old for block in (page.content or {}).get("blocks") or [] if isinstance(block, dict)]
        if len(old) != 1 or len(blocks) != 1 or blocks[0].get("kind") != "assessment":
            continue
        key = (blocks[0].get("content") or {}).get("assessment")
        if key not in KINDS:
            continue
        assessments.assessment(key)
        now = datetime.now(timezone.utc).isoformat()
        if db.exec(select(LearningResponseAttempt).where(LearningResponseAttempt.page_id == old[0].id)).first():
            kept = LearningActivity(activity_uuid=f"learning_activity_{uuid4()}", org_id=activity.org_id, title=f"{activity.title} (before {TITLES[key]} had pages)",
                                    description="", settings={SUPERSEDED: activity.activity_uuid}, creation_date=now, update_date=now)
            db.add(kept)
            db.flush()
            old[0].activity_id = int(kept.id)  # type: ignore[arg-type]
            db.add(old[0])
        else:
            db.delete(old[0])
        db.flush()
        build(db, activity, key, now)
        upgraded += 1
    return upgraded


# ---- on the portfolio ---------------------------------------------------------------------------------------------


def standalone_activity(db: Session, key: str) -> LearningActivity:
    """The platform's own copy of a built-in, played from the portfolio outside any plan: the same pages a plan's step gets."""
    from datetime import datetime, timezone

    from src.services.orgs.owner import require_owner_org

    # Named by its pages' content: when the pages change, a new copy is made and runs already begun keep theirs.
    stamp = sha1(repr(pages(key)).encode()).hexdigest()[:10]
    uuid = f"learning_activity_builtin_{key}_{stamp}"
    activity = db.exec(select(LearningActivity).where(LearningActivity.activity_uuid == uuid)).first()
    if activity is None:
        now = datetime.now(timezone.utc).isoformat()
        activity = LearningActivity(activity_uuid=uuid, org_id=int(require_owner_org(db).id), title=TITLES[key], description="",  # type: ignore[arg-type]
                                    settings={}, creation_date=now, update_date=now)
        db.add(activity)
        db.flush()
        build(db, activity, key, now)
        db.commit()
        db.refresh(activity)
    return activity


def start_standalone(db: Session, current_user: Any, key: str) -> dict:
    """{activity, run}: the learner's unfinished run of a built-in from the portfolio, or a new one (taking it again)."""
    from datetime import datetime
    from uuid import uuid4

    from src.db.learning import LearningRunStatus
    from src.services.learning import lookups, run_navigation

    activity = standalone_activity(db, key)
    run = db.exec(select(LearningRun).where(LearningRun.activity_id == activity.id, LearningRun.user_id == current_user.id,
                                            LearningRun.goal_id == None, LearningRun.status != LearningRunStatus.COMPLETED)  # noqa: E711
                  .order_by(LearningRun.id.desc())).first()  # type: ignore[union-attr]
    if run is None:
        now = datetime.utcnow()
        run = LearningRun(run_uuid=f"learning_run_{uuid4()}", activity_id=int(activity.id), org_id=activity.org_id,  # type: ignore[arg-type]
                          user_id=current_user.id, started_at=now, creation_date=str(now), update_date=str(now))
        db.add(run)
        db.commit()
        db.refresh(run)
    found = list(db.exec(select(LearningPage).where(LearningPage.activity_id == activity.id).order_by(LearningPage.order)).all())  # type: ignore[arg-type]
    return {"activity": lookups._serialize_activity(activity, found).model_dump(), "run": run_navigation._serialize_run(db, run).model_dump()}
