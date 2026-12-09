"""One record of each experience, read by both the phases and the portfolio (PL-15, DEV-350).

An experience is a portfolio timeline entry (``TimelineEntry``): school, a job, volunteering or anything else
the learner does, with a start and, unless it's ongoing, an end (R1). The life plan stores no experiences
of its own: a phase's ``activities`` are worked out from these records whenever the plan is read, and a
saved plan's activities are written back to them (R3). So adding, changing or removing one in either place
is the same change in the other.

Where an experience shows (R2):

- one made in a phase (``details.plan.phase_id``, its anchor) shows in that phase and takes the phase's dates,
  which follow the phase when it moves. Changing its dates on the portfolio drops the anchor;
- every other one shows in each phase its dates overlap, whether that's part of one phase or several.

The plan-only fields (which school, career code, level, apprentice) live in ``details.plan.activity``; the
title and organization are the entry's own, so the two never disagree. A job keeps its career code, so each
phase it covers still suggests its pay for the budget (R5). Experiences made from a phase start private: they
can be plans, not yet lived, so they stay off the public portfolio until the learner shows them (R6).
"""

from __future__ import annotations

from copy import deepcopy
from datetime import UTC, datetime
from uuid import uuid4

from sqlmodel import Session, col, select

from src.db.portfolio import Portfolio, PortfolioContentStatus, PortfolioVisibility, TimelineEntry

PLAN = "plan"
# Timeline kinds that are something the learner does over time; awards and milestones are moments, not phases.
SHOWN_IN_PHASES = {"employment", "work_career", "education", "training", "learning_experiences", "volunteering",
                   "leadership_service", "teams_activities", "experience", "other"}
WORKING_TYPES = {"employment", "work_career"}
LEARNING_TYPES = {"education", "training", "learning_experiences"}
ENTRY_TYPE = {"working": "employment", "learning": "education"}
# What a phase activity says when it has nothing more specific: also the experience's title then.
KIND_TITLES = {"learning": "School", "working": "Working", "looking": "Looking for work", "caring": "Caring for someone",
               "gap": "Gap time", "other": "Something else"}
# Plan-only fields an experience keeps; title and organization are the entry's own columns (a job's title is its career_title).
PLAN_FIELDS = ("kind", "level", "school_id", "schools", "career", "career_title", "apprentice")


def _now() -> str:
    return datetime.now(UTC).isoformat()


def _mi(value: str | None) -> int | None:
    """Months since year 0 from "YYYY-MM" or "YYYY-MM-DD"."""
    try:
        year, month = str(value)[:7].split("-")
        return int(year) * 12 + int(month) - 1
    except (TypeError, ValueError):
        return None


def _ym(index: int) -> str:
    return f"{index // 12:04d}-{index % 12 + 1:02d}"


def phase_spans(document: dict) -> dict[str, tuple[int, int]]:
    """Each dated phase's first and last month, as the plans pages work them out: a phase starts on ``starts``
    (older plans run one after another from the plan's start) and lasts ``months``. Undated phases and skips
    take no time and have no span."""
    phases = [p for p in document.get("phases") or [] if isinstance(p, dict) and p.get("id")]
    spans: dict[str, tuple[int, int]] = {}
    at = _mi(document.get("start"))
    sequential = not any(p.get("starts") for p in phases)
    for phase in phases:
        length = 0 if phase.get("undated") or phase.get("pass") else max(1, int(phase.get("months") or 12))
        start = at if sequential else _mi(phase.get("starts"))
        if start is not None and length:
            spans[phase["id"]] = (start, start + length - 1)
        if sequential and at is not None:
            at += length
    return spans


def _span(entry: TimelineEntry) -> tuple[int, int] | None:
    start = _mi(entry.start_date)
    if start is None:
        return None
    if entry.is_current:
        return start, 10**6
    end = _mi(entry.end_date)
    return start, max(start, end if end is not None else start)


def _portfolio(db: Session, user_id: int) -> Portfolio | None:
    return db.exec(select(Portfolio).where(Portfolio.user_id == user_id)).first()


def records(db: Session, user_id: int) -> list[TimelineEntry]:
    """The learner's experiences: their timeline entries that aren't archived."""
    portfolio = _portfolio(db, user_id)
    if portfolio is None:
        return []
    return list(db.exec(select(TimelineEntry).where(TimelineEntry.portfolio_id == portfolio.id, TimelineEntry.status != PortfolioContentStatus.ARCHIVED.value)
                        .order_by(col(TimelineEntry.start_date), col(TimelineEntry.id))).all())


def _meta(entry: TimelineEntry) -> dict:
    meta = (entry.details or {}).get(PLAN)
    return meta if isinstance(meta, dict) else {}


def _kind(entry: TimelineEntry) -> str:
    kind = (_meta(entry).get("activity") or {}).get("kind")
    if kind in KIND_TITLES:
        return kind
    return "working" if entry.entry_type in WORKING_TYPES else "learning" if entry.entry_type in LEARNING_TYPES else "other"


def activity(entry: TimelineEntry) -> dict:
    """The experience as a phase activity."""
    kept = {key: value for key, value in (_meta(entry).get("activity") or {}).items() if key in PLAN_FIELDS and value not in (None, "", [], False)}
    kind = _kind(entry)
    out: dict = {**kept, "kind": kind, "experience_uuid": entry.timeline_uuid}
    title = entry.title if entry.title != KIND_TITLES[kind] else ""
    if kind == "working":
        out.update({"career_title": title or None, "employer": entry.organization or None})
    elif kind == "learning":
        school = entry.organization or title
        out.update({"school": school or None, "field": title if entry.organization and title and title != entry.organization else None})
    elif title:
        out["title"] = title
    return {key: value for key, value in out.items() if value is not None}


def _shows_in(entry: TimelineEntry, phase_id: str, spans: dict[str, tuple[int, int]]) -> bool:
    anchor = _meta(entry).get("phase_id")
    if anchor:
        return anchor == phase_id
    if entry.entry_type not in SHOWN_IN_PHASES or phase_id not in spans:
        return False
    span = _span(entry)
    return bool(span) and span[0] <= spans[phase_id][1] and spans[phase_id][0] <= span[1]  # type: ignore[index]


def placed(entries: list[TimelineEntry], document: dict) -> dict[str, list[TimelineEntry]]:
    """Which experiences show in each phase."""
    spans = phase_spans(document)
    phase_ids = [p["id"] for p in document.get("phases") or [] if isinstance(p, dict) and p.get("id")]
    return {pid: [e for e in entries if _shows_in(e, pid, spans)] for pid in phase_ids}


def filled(db: Session, user_id: int, document: dict | None) -> dict:
    """The plan document with each phase's activities read from the learner's experiences."""
    document = deepcopy(document or {})
    by_phase = placed(records(db, user_id), document)
    for phase in document.get("phases") or []:
        if isinstance(phase, dict) and phase.get("id") in by_phase:
            phase["activities"] = [activity(entry) for entry in by_phase[phase["id"]]][:8]
    return document


def stripped(document: dict) -> dict:
    """The plan document as stored: no experiences of its own."""
    return {**document, "phases": [{key: value for key, value in phase.items() if key != "activities"} if isinstance(phase, dict) else phase
                                   for phase in document.get("phases") or []]}


# Writing a saved plan back -----------------------------------------------------------------

def _same(entry: TimelineEntry, raw: dict) -> bool:
    mine = activity(entry)
    return all((mine.get(key) or None) == (raw.get(key) or None) for key in ("kind", "career", "career_title", "employer", "school", "school_id", "level", "field", "title"))


def _write(entry: TimelineEntry, raw: dict) -> None:
    """Put a phase activity's fields on its experience."""
    kind = raw.get("kind") if raw.get("kind") in KIND_TITLES else "other"
    if kind == "working":
        title, organization = raw.get("career_title") or raw.get("employer") or "", raw.get("employer") or ""
    elif kind == "learning":
        # No field of study: the school is the title alone, so the card doesn't say it twice.
        title, organization = raw.get("field") or raw.get("school") or "", raw.get("school") if raw.get("field") else ""
    else:
        title, organization = raw.get("title") or "", entry.organization if entry.id else ""
    entry.title = (title or KIND_TITLES[kind])[:200]
    entry.organization = organization[:200]
    if entry.entry_type not in SHOWN_IN_PHASES or _kind(entry) != kind:
        entry.entry_type = ENTRY_TYPE.get(kind, "other")
    meta = _meta(entry)
    entry.details = {**(entry.details or {}), PLAN: {**meta, "activity": {key: raw.get(key) for key in PLAN_FIELDS if raw.get(key) not in (None, "", [])} | {"kind": kind}}}


def _place(entry: TimelineEntry, span: tuple[int, int] | None) -> None:
    """An anchored experience takes its phase's dates."""
    if span is None:
        return
    entry.start_date, entry.end_date, entry.is_current = _ym(span[0]), _ym(span[1]), False
    entry.start_precision, entry.end_precision = "month", "month"


def _ensure_portfolio(db: Session, user_id: int) -> Portfolio:
    """The learner's portfolio, started bare (no commit: the caller owns the transaction). Its sections are
    added the first time the portfolio opens."""
    from src.db.users import User
    from src.services.users.names import shown_name

    found = _portfolio(db, user_id)
    if found is not None:
        return found
    user, now = db.get(User, user_id), _now()
    portfolio = Portfolio(portfolio_uuid=f"por_{uuid4().hex}", user_id=user_id, display_name=shown_name(user) if user else "", creation_date=now, update_date=now)
    db.add(portfolio)
    db.flush()
    return portfolio


def new_entry(db: Session, portfolio: Portfolio, raw: dict, phase_id: str, span: tuple[int, int] | None, now: str) -> TimelineEntry:
    """An experience made in a phase: anchored to it, private until the learner shows it (R6)."""
    from src.services.portfolio import _unique_timeline_slug

    entry = TimelineEntry(timeline_uuid=f"tml_{uuid4().hex}", portfolio_id=int(portfolio.id), title="", entry_type="other", details={PLAN: {"phase_id": phase_id}},  # type: ignore[arg-type]
                          status=PortfolioContentStatus.PUBLISHED, visibility=PortfolioVisibility.PRIVATE, slug="", source="phase", creation_date=now, update_date=now)
    _write(entry, raw)
    _place(entry, span)
    entry.slug = _unique_timeline_slug(int(portfolio.id), entry.title, db)  # type: ignore[arg-type]
    db.add(entry)
    db.flush()
    return entry


def sync(db: Session, user_id: int, document: dict) -> dict:
    """Write a saved plan's phase activities back to the learner's experiences, and return the document to
    store (without them). Only the learner's own experiences are ever changed: an ``experience_uuid`` that
    isn't theirs, or that wasn't showing in the phase it was sent in, makes a new experience instead.
    One that was showing in a phase and isn't sent there any more was removed: it's archived, as the
    portfolio removes one, so it goes from every phase and the timeline."""
    entries = records(db, user_id)
    mine = {entry.timeline_uuid: entry for entry in entries}
    stored = db.exec(select(_plan_model()).where(_plan_model().user_id == user_id)).first()
    before = placed(entries, filled_dates(stored.document if stored else {}, document))
    spans, now = phase_spans(document), _now()
    portfolio = None
    sent: dict[str, set[str]] = {}
    for phase in document.get("phases") or []:
        if not isinstance(phase, dict) or not phase.get("id"):
            continue
        shown = {entry.timeline_uuid for entry in before.get(phase["id"], [])}
        here = sent.setdefault(phase["id"], set())
        for raw in phase.get("activities") or []:
            if not isinstance(raw, dict):
                continue
            uuid = raw.get("experience_uuid")
            # A record that belongs here by its dates is the same one, even in a phase just added (a copied option).
            if uuid in mine and uuid not in shown and uuid not in here and _shows_in(mine[uuid], phase["id"], spans):
                shown.add(uuid)
            if uuid not in shown or uuid in here:
                # Sent without its record (a new one, or the same pick repeated before the reply came back).
                uuid = next((u for u in sorted(shown - here) if _same(mine[u], raw)), None)
            if uuid:
                here.add(uuid)
                if not _same(mine[uuid], raw):
                    _write(mine[uuid], raw)
                    mine[uuid].update_date = now
                    db.add(mine[uuid])
                continue
            portfolio = portfolio or _ensure_portfolio(db, user_id)
            made = new_entry(db, portfolio, raw, phase["id"], spans.get(phase["id"]), now)
            mine[made.timeline_uuid] = made
            here.add(made.timeline_uuid)
    removed = {e.timeline_uuid for pid, shown in before.items() if pid in sent for e in shown if e.timeline_uuid not in sent[pid]}
    for entry in entries:
        anchor = _meta(entry).get("phase_id")
        if entry.timeline_uuid in removed or (anchor and anchor not in sent):
            # Removed from a phase, or made in one that's gone: archived, as the portfolio removes one.
            entry.status, entry.update_date = PortfolioContentStatus.ARCHIVED, now
            db.add(entry)
        elif anchor in spans:
            _place(entry, spans[anchor])
            db.add(entry)
    db.flush()
    return stripped(document)


def filled_dates(stored: dict, saved: dict) -> dict:
    """What the learner was looking at: the stored phases, with the saved document's phases added so a new phase
    isn't mistaken for one whose experiences were all removed."""
    phases = {p.get("id"): p for p in stored.get("phases") or [] if isinstance(p, dict)}
    for phase in saved.get("phases") or []:
        if isinstance(phase, dict) and phase.get("id") not in phases:
            phases[phase.get("id")] = {key: value for key, value in phase.items() if key != "activities"}
    return {**stored, "phases": list(phases.values())} if stored else {**saved, "phases": list(phases.values())}


def _plan_model():
    from src.db.life_plans import LifePlan

    return LifePlan


# The portfolio side -----------------------------------------------------------------------

def snapshot(entry: TimelineEntry) -> tuple:
    return entry.start_date, entry.end_date, entry.is_current, deepcopy(_meta(entry))


def portfolio_edited(db: Session, user_id: int, entry: TimelineEntry, before: tuple | None) -> None:
    """After the learner adds, changes or archives an experience on the portfolio. Its plan fields survive a
    details rewrite; new dates there win over its phase's (the anchor goes). Their plan's revision moves on,
    so a plan page open with the old experiences can't save over the change."""
    if before is not None:
        meta = {**before[3], **_meta(entry)}
        if meta.get("phase_id") and tuple(before[:3]) != (entry.start_date, entry.end_date, entry.is_current):
            meta.pop("phase_id")
        if meta:
            entry.details = {**(entry.details or {}), PLAN: meta}
            db.add(entry)
    plan = db.exec(select(_plan_model()).where(_plan_model().user_id == user_id)).first()
    if plan is not None:
        plan.revision += 1
        plan.update_date = _now()
        db.add(plan)


# Moving over (R4) ---------------------------------------------------------------------------

def move_phase_activities(db: Session, dry_run: bool = False) -> dict:
    """Every experience kept in a phase becomes an experience record in that phase, placed by the phase's dates
    and private (R6); the plan then keeps none. Timeline experiences need no move: they already show in the
    phases their dates overlap. Where both described the same thing, both stay (duplication over desync).
    Counts what it does (or, with ``dry_run``, would do) and doesn't commit."""
    LifePlan = _plan_model()
    summary = {"plans": 0, "phase_experiences_moved": 0, "timeline_experiences_now_in_phases": 0, "learners": 0}
    now = _now()
    for plan in db.exec(select(LifePlan).order_by(col(LifePlan.id))).all():
        document = plan.document or {}
        phases = [p for p in document.get("phases") or [] if isinstance(p, dict)]
        spans = phase_spans(document)
        moving = [(p["id"], raw) for p in phases if p.get("id") for raw in p.get("activities") or [] if isinstance(raw, dict)]
        shown = [e for e in records(db, int(plan.user_id)) if not _meta(e).get("phase_id") and any(_shows_in(e, pid, spans) for pid in spans)]
        summary["timeline_experiences_now_in_phases"] += len(shown)
        if moving:
            summary["plans"] += 1
            summary["phase_experiences_moved"] += len(moving)
        if moving or shown:
            summary["learners"] += 1
        if dry_run or not any("activities" in p for p in phases):
            continue
        if moving:
            portfolio = _ensure_portfolio(db, int(plan.user_id))
            for phase_id, raw in moving:
                new_entry(db, portfolio, {k: v for k, v in raw.items() if k != "experience_uuid"}, phase_id, spans.get(phase_id), now)
        plan.document = stripped(document)
        db.add(plan)
    db.flush()
    return summary
