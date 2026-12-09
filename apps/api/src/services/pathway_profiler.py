"""The pathway profiler (C-8): which of four pathways fits a learner, Care, Create, Build or Explore.

Our own rework of the L2L Quickstart Pathway Assessment (v0.13.0 starter plans page). The learner rates 20
activity cards, five per pathway, on five points (Not for me 1 … Love it 5). Each pathway sums its five cards,
5 to 25. When the top two are within 2 points the learner picks "a better Saturday" between them; skipped, the
result names both ("Build, with a lot of Create"). No pathway above 12 is "Still exploring".

Strengths (up to 3) and global goals (1 to 3) aren't scored: strengths become portfolio Strengths and the goals
the result's Causes. What's hard about planning is the learner's own (PN-81): it never goes in the result, the
activity's answers or anywhere staff see. It's kept in the learner's private account details, which only they
and Coach read.
"""

from __future__ import annotations

import random
from datetime import datetime, timezone
from typing import Any
from uuid import uuid4

from fastapi import HTTPException
from sqlmodel import Session, select

from src.db.portfolio import ProfileTrait
from src.db.portfolio_records import PortfolioResult, ResultWrite
from src.db.users import PublicUser, User
from src.services import portfolio as portfolio_service, portfolio_results

SOURCE = "pathway_profiler"
REFERENCE = "l2l-pathway-profiler"
TEMPLATE = "pathway"
NAME = "Pathway"
KIND = "pathway"
MIN, MAX = 5, 25
TIE_GAP = 2
EXPLORING_AT = 12  # no pathway above this is "Still exploring"
WORRIES_KEY = "planning_worries"

PATHWAYS: dict[str, dict[str, str]] = {
    "care": {"label": "Care", "meaning": "You light up helping people grow, heal and belong. Think teaching, health care, counseling and community work.",
             "saturday": "Helping a friend through a tough week"},
    "create": {"label": "Create", "meaning": "You like turning ideas into things others can see, hear or use. Think art, design, media, writing and starting something new.",
               "saturday": "Making something to share: a song, a video or a design"},
    "build": {"label": "Build", "meaning": "You like making things that work, with your hands, tools or code. Think skilled trades, engineering and technology.",
              "saturday": "Fixing or building something that works"},
    "explore": {"label": "Explore", "meaning": "You want to figure out how the world works. Think science, research, nature, travel and investigating.",
                "saturday": "Heading somewhere new to see what's there"},
}

CARDS: list[dict[str, str]] = [
    {"key": "community", "pathway": "care", "title": "Helping my community", "line": "Volunteering, organizing, helping neighbors"},
    {"key": "teaching", "pathway": "care", "title": "Teaching and coaching", "line": "Helping someone learn a skill or get better at it"},
    {"key": "health", "pathway": "care", "title": "Caring for people's health", "line": "Nursing, therapy, first aid"},
    {"key": "listening", "pathway": "care", "title": "Listening and supporting", "line": "Being the one people come to when things are hard"},
    {"key": "standing_up", "pathway": "care", "title": "Standing up for others", "line": "Fighting for fairness or a cause you believe in"},
    {"key": "art_music", "pathway": "create", "title": "Art and music", "line": "Drawing, painting, playing or performing"},
    {"key": "designing", "pathway": "create", "title": "Designing things", "line": "Products, spaces, clothes or apps that look and feel good"},
    {"key": "writing", "pathway": "create", "title": "Writing and speaking", "line": "Stories, speeches, blogs or scripts"},
    {"key": "media", "pathway": "create", "title": "Making videos and media", "line": "Videos, podcasts or social posts"},
    {"key": "starting", "pathway": "create", "title": "Starting something new", "line": "Launching a project, a club or a business"},
    {"key": "building", "pathway": "build", "title": "Building things", "line": "Constructing and physically making things"},
    {"key": "tools", "pathway": "build", "title": "Tools and machines", "line": "Working with tools, materials and machines"},
    {"key": "coding", "pathway": "build", "title": "Coding and robotics", "line": "Making apps, games or robots"},
    {"key": "engineering", "pathway": "build", "title": "Solving engineering problems", "line": "Using math and science to make something work"},
    {"key": "trades", "pathway": "build", "title": "Skilled trades", "line": "Carpentry, electrical, auto or welding"},
    {"key": "nature", "pathway": "explore", "title": "Nature and animals", "line": "Being outdoors, caring for animals, protecting wild places"},
    {"key": "travel", "pathway": "explore", "title": "Travel and new places", "line": "Discovering new places and cultures"},
    {"key": "adventure", "pathway": "explore", "title": "Outdoor adventure", "line": "Hiking, camping and physical challenges"},
    {"key": "research", "pathway": "explore", "title": "Puzzles and research", "line": "Figuring things out and making sense of data"},
    {"key": "investigating", "pathway": "explore", "title": "Investigating", "line": "Experiments, detective work, finding out what's true"},
]
SCALE = ["Not for me", "Not really", "Not sure", "Kind of", "Love it"]

STRENGTHS: dict[str, str] = {
    "numbers": "Numbers and logic", "words": "Words and writing", "music": "Music and rhythm", "hands": "Moving and using my hands",
    "picturing": "Picturing ideas and designs", "people": "Getting along with people", "self": "Knowing myself", "outdoors": "Nature and the outdoors",
}
UNSURE = "unsure"  # "Still figuring it out"
MAX_STRENGTHS = 3

CAUSES: dict[str, str] = {
    "1": "Ending poverty and making sure everyone has the basics", "2": "Access to enough nutritious food",
    "3": "Improving healthcare and well-being of all people", "4": "Access to quality education and learning",
    "5": "Opportunities for all genders to thrive", "6": "Clean water and toilets for everyone",
    "7": "Create clean energy sources", "8": "Job opportunities and fair working conditions",
    "9": "Inclusive and sustainable industrialization", "10": "Help all people have equal opportunities",
    "11": "Sustainable and inclusive cities and communities", "12": "Reduce waste to protect resources",
    "13": "Acting on climate change", "14": "Preserve our oceans and marine life",
    "15": "Protect and restore forests, wildlife and biodiversity", "16": "Building accountable and inclusive institutions",
}
CAUSE_TITLES: dict[str, str] = {
    "1": "No poverty", "2": "Zero hunger", "3": "Good health and well-being", "4": "Quality education", "5": "Gender equality",
    "6": "Clean water and sanitation", "7": "Affordable and clean energy", "8": "Decent work and economic growth",
    "9": "Industry, innovation and infrastructure", "10": "Reduced inequalities", "11": "Sustainable cities and communities",
    "12": "Responsible consumption and production", "13": "Climate action", "14": "Life below water", "15": "Life on land",
    "16": "Peace, justice and strong institutions",
}
MAX_CAUSES = 3

WORRIES: dict[str, str] = {
    "direction": "No clear direction", "prepared": "Not feeling prepared", "stress": "Stress or anxiety", "money": "Money and debt",
    "college_pressure": "Pressure to go to college", "experience": "No real-world experience", "mentors": "No mentors or connections",
}
MAX_OTHER = 200


def deck(seed: int | str | None = None) -> list[dict[str, str]]:
    """The 20 cards, shuffled for one learner (the same order each time they open it), never two from the same
    pathway in a row: four rounds, each one card from every pathway in a shuffled order that doesn't start with
    the pathway the last round ended on."""
    rng = random.Random(f"{REFERENCE}:{seed}")
    piles = {key: [card for card in CARDS if card["pathway"] == key] for key in PATHWAYS}
    for pile in piles.values():
        rng.shuffle(pile)
    ordered: list[dict[str, str]] = []
    rounds = max(len(pile) for pile in piles.values())
    for _ in range(rounds):
        order = list(PATHWAYS)
        rng.shuffle(order)
        if ordered and order[0] == ordered[-1]["pathway"]:
            order.append(order.pop(0))
        ordered.extend(piles[key].pop() for key in order if piles[key])
    return ordered


def material(seed: int | str | None = None) -> dict:
    """Everything the profiler asks, with the cards in this learner's order."""
    return {
        "pathways": [{"key": key, **value} for key, value in PATHWAYS.items()],
        "cards": deck(seed),
        "scale": [{"value": index + 1, "label": label} for index, label in enumerate(SCALE)],
        "strengths": [{"key": key, "label": label} for key, label in STRENGTHS.items()],
        "causes": [{"key": key, "title": CAUSE_TITLES[key], "label": label} for key, label in CAUSES.items()],
        "worries": [{"key": key, "label": label} for key, label in WORRIES.items()],
        "max_strengths": MAX_STRENGTHS, "max_causes": MAX_CAUSES, "min": MIN, "max": MAX, "tie_gap": TIE_GAP, "exploring_at": EXPLORING_AT,
    }


def scores(ratings: dict[str, int]) -> dict[str, int]:
    """Each pathway's total, 5 to 25. Every card needs a rating from 1 to 5."""
    keys = {card["key"]: card["pathway"] for card in CARDS}
    if not isinstance(ratings, dict) or set(ratings) != set(keys) or any(not isinstance(value, int) or isinstance(value, bool) or not 1 <= value <= 5 for value in ratings.values()):
        raise HTTPException(status_code=422, detail=f"Rate all {len(keys)} cards from 1 to 5")
    totals = {key: 0 for key in PATHWAYS}
    for key, value in ratings.items():
        totals[keys[key]] += value
    return totals


def ranked(totals: dict[str, int]) -> list[str]:
    order = list(PATHWAYS)
    return sorted(order, key=lambda key: (-totals[key], order.index(key)))


def needs_tiebreak(totals: dict[str, int]) -> bool:
    top, second = ranked(totals)[:2]
    return totals[top] > EXPLORING_AT and totals[top] - totals[second] <= TIE_GAP


def outcome(totals: dict[str, int], tiebreak: str | None) -> dict[str, Any]:
    """The pathway, the one it's close to when the tie-breaker was skipped, and the line the portfolio shows."""
    top, second = ranked(totals)[:2]
    if totals[top] <= EXPLORING_AT:
        return {"pathway": None, "also": None, "summary": "Still exploring"}
    if needs_tiebreak(totals):
        if tiebreak in (top, second):
            return {"pathway": tiebreak, "also": None, "summary": PATHWAYS[tiebreak]["label"]}
        return {"pathway": top, "also": second, "summary": f"{PATHWAYS[top]['label']}, with a lot of {PATHWAYS[second]['label']}"}
    return {"pathway": top, "also": None, "summary": PATHWAYS[top]["label"]}


def check(answers: Any) -> dict:
    """The answers as the profiler takes them; raises 422 naming what's missing. Worries are never part of the
    answers: they're saved on their own, privately (PN-81), so an activity's answers can't carry them to staff."""
    if not isinstance(answers, dict):
        raise HTTPException(status_code=422, detail="Answer the profiler")
    if "worries" in answers or WORRIES_KEY in answers:
        raise HTTPException(status_code=422, detail="What's hard about planning is saved privately, not with the answers")
    unknown = set(answers) - {"ratings", "tiebreak", "strengths", "causes"}
    if unknown:
        raise HTTPException(status_code=422, detail=f"Unknown answers: {', '.join(sorted(unknown))}")
    totals = scores(answers.get("ratings"))  # type: ignore[arg-type]
    tiebreak = answers.get("tiebreak")
    if tiebreak is not None and (tiebreak not in PATHWAYS or tiebreak not in ranked(totals)[:2] or not needs_tiebreak(totals)):
        raise HTTPException(status_code=422, detail="The tie-breaker picks one of the two closest pathways")
    strengths = answers.get("strengths") or []
    if not isinstance(strengths, list) or any(item not in STRENGTHS and item != UNSURE for item in strengths) or len(set(strengths)) != len(strengths) \
            or (UNSURE in strengths and len(strengths) > 1) or len(strengths) > MAX_STRENGTHS:
        raise HTTPException(status_code=422, detail=f"Pick up to {MAX_STRENGTHS} strengths, or still figuring it out")
    causes = answers.get("causes") or []
    if not isinstance(causes, list) or not 1 <= len(causes) <= MAX_CAUSES or any(item not in CAUSES for item in causes) or len(set(causes)) != len(causes):
        raise HTTPException(status_code=422, detail=f"Pick 1 to {MAX_CAUSES} global goals")
    return {"ratings": answers["ratings"], "tiebreak": tiebreak, "strengths": strengths, "causes": causes}


def _top_cards(ratings: dict[str, int]) -> list[str]:
    order = [card["key"] for card in CARDS]
    best = sorted(order, key=lambda key: (-ratings[key], order.index(key)))[:3]
    titles = {card["key"]: card["title"] for card in CARDS}
    return [titles[key] for key in best]


def _add_strengths(current_user: PublicUser, labels: list[str], db: Session) -> None:
    """Picked strengths join the learner's portfolio Strengths; the ones they already have stay as they are."""
    if not labels:
        return
    portfolio = portfolio_service.get_or_create_portfolio(current_user, db)
    have = db.exec(select(ProfileTrait).where(ProfileTrait.portfolio_id == portfolio.id, ProfileTrait.trait_type == "strength")).all()
    known = {row.label.strip().lower() for row in have}
    now = datetime.now(timezone.utc).isoformat()
    order = max((row.sort_order for row in have), default=-1)
    for label in labels:
        if label.lower() in known:
            continue
        order += 1
        db.add(ProfileTrait(trait_uuid=f"trt_{uuid4().hex}", portfolio_id=portfolio.id or 0, trait_type="strength", label=label,
                            source=SOURCE, source_reference=REFERENCE, sort_order=order, creation_date=now, update_date=now))
    portfolio_results.sync_trait_result(db, portfolio, "strength")


def mine(current_user: PublicUser, db: Session) -> PortfolioResult | None:
    portfolio = portfolio_service.get_or_create_portfolio(current_user, db)
    return db.exec(select(PortfolioResult).where(PortfolioResult.portfolio_id == portfolio.id, PortfolioResult.source == SOURCE,
                                                 PortfolioResult.source_reference == REFERENCE)).first()


def latest(current_user: PublicUser, db: Session) -> dict:
    """The profiler in this learner's card order, and their result if they've taken it (PN-79: keep it or take it again)."""
    row = mine(current_user, db)
    return {"profiler": material(current_user.user_uuid), "taken": portfolio_results.result_dto(row) if row else None}


def with_tiebreak(totals: dict[str, int], tiebreak: str | None) -> dict[str, int]:
    """The scores shown and kept: the pathway the tie-breaker picked gets one more point (Henry, 2026-12-08). The
    outcome is still worked out on the cards' own totals."""
    if tiebreak in PATHWAYS and needs_tiebreak(totals) and tiebreak in ranked(totals)[:2]:
        return {**totals, tiebreak: totals[tiebreak] + 1}
    return totals


def result_write(answers: Any) -> tuple[ResultWrite, dict, list[str]]:
    """The Pathway result these answers make, as saved and as the activity's last page shows it before saving."""
    checked = check(answers)
    totals = scores(checked["ratings"])
    found = outcome(totals, checked["tiebreak"])
    shown = with_tiebreak(totals, checked["tiebreak"])
    strengths = [STRENGTHS[key] for key in checked["strengths"] if key in STRENGTHS]
    data = {
        "template": TEMPLATE, "scores": shown, "min": MIN, "max": MAX, **found, "top_cards": _top_cards(checked["ratings"]),
        "strengths": strengths, "causes": [CAUSE_TITLES[key] for key in checked["causes"]], "quiz": REFERENCE, "answers": checked,
    }
    payload = ResultWrite(kind=KIND, name=NAME, summary=found["summary"], data=data, taken_on=datetime.now(timezone.utc).strftime("%Y-%m"), visibility="public")
    return payload, {**found, "scores": shown}, strengths


def take(answers: Any, current_user: PublicUser, db: Session) -> dict:
    """Score the answers and write the learner's one Pathway result (taking it again updates it)."""
    payload, found, strengths = result_write(answers)
    _add_strengths(current_user, strengths, db)
    result = portfolio_results.record_result(current_user, payload, SOURCE, REFERENCE, db)
    return {"result": result, **found}


def _clean_worries(worries: Any) -> dict:
    if not isinstance(worries, dict):
        raise HTTPException(status_code=422, detail="Pick what's hard, or type your own")
    picked = worries.get("picked") or []
    other = " ".join(str(worries.get("other") or "").split())[:MAX_OTHER]
    if not isinstance(picked, list) or any(item not in WORRIES for item in picked):
        raise HTTPException(status_code=422, detail="Unknown choice")
    return {"picked": list(dict.fromkeys(picked)), "other": other}


def save_worries(worries: Any, current_user: PublicUser, db: Session) -> dict:
    """What the learner finds hard about planning, kept in their private account details: only they and Coach read
    it (PN-81). Never on the portfolio, the result or the activity's answers."""
    cleaned = _clean_worries(worries)
    user = db.get(User, current_user.id)
    if not user:
        raise HTTPException(status_code=404, detail="Not found")
    details = dict(user.details or {})
    if cleaned["picked"] or cleaned["other"]:
        details[WORRIES_KEY] = {**cleaned, "updated": datetime.now(timezone.utc).isoformat()}
    else:
        details.pop(WORRIES_KEY, None)
    user.details = details
    db.add(user)
    db.commit()
    return worries_of(user)


def worries_of(user: User | PublicUser | None) -> dict:
    """The learner's own worries, as labels; empty when they've picked none."""
    found = ((getattr(user, "details", None) or {}).get(WORRIES_KEY) or {}) if user else {}
    picked = [key for key in found.get("picked") or [] if key in WORRIES]
    return {"picked": picked, "labels": [WORRIES[key] for key in picked], "other": found.get("other") or ""}
