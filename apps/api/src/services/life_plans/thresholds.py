"""A learner's threshold: the change out of one phase into the next (PL-13, TR-01 to TR-18).

Five sections in order (TR-02). Communication is open from the start; each next one unlocks when the learner
chooses, once the one before it has enough (TR-03), or straight away when the learner opens the threshold at the
section an urgent change needs (TR-16). Everything stays open and changeable once unlocked (TR-04), and changing
the choice keeps everything, flagging goals added for another option rather than deleting them (TR-17).

The threshold is the learner's own: only they and people they share their phases with read it (TR-18). No staff
or org route reads this table.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Literal
from uuid import uuid4

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlmodel import Session, select

from src.db.life_plans import LifePlan, PhaseThreshold
from src.db.users import PublicUser, User
from src.services.life_plans import threshold_questions

Section = Literal["communication", "analysis", "synthesis", "valuing", "execution"]
SECTIONS: tuple[Section, ...] = ("communication", "analysis", "synthesis", "valuing", "execution")
Mood = Literal["worried", "unsure", "okay", "hopeful", "excited"]

# TR-03: how much of the section before is enough to unlock the next one.
ANSWERED_FOR_SYNTHESIS = 3
OPTIONS_FOR_VALUING = 2


class Doc(BaseModel):
    model_config = ConfigDict(extra="ignore")


class CheckIn(Doc):
    id: str
    mood: Mood
    note: str = Field(default="", max_length=500)
    on: str


class Attached(Doc):
    """A resource or an insight attached to an answer (TR-07): what the learner found it in."""
    kind: Literal["resource", "insight"]
    key: str = Field(max_length=80)
    title: str = Field(max_length=200)


class Question(Doc):
    id: str
    text: str = Field(max_length=300)
    answer: str = Field(default="", max_length=1000)
    attached: Attached | None = None
    suggested: bool = False
    added: str = ""


class ThresholdGoal(Doc):
    """A goal to finish before the move (TR-12). `option` is the option it was added for, when it was one (TR-17)."""
    goal_uuid: str = Field(max_length=80)
    option: str | None = Field(default=None, max_length=40)


class ThresholdData(Doc):
    check_ins: list[CheckIn] = Field(default_factory=list, max_length=1000)
    questions: list[Question] = Field(default_factory=list, max_length=80)
    unlocked: list[Section] = Field(default_factory=lambda: ["communication"])
    # Sections (and "threshold") whose explainer the learner has seen, so it opens by itself only once (TR-05).
    explained: list[str] = Field(default_factory=list)
    set_aside: dict[str, str] = Field(default_factory=dict)
    choice: str | None = None
    backup: str | None = None
    chosen_on: str | None = None
    goals: list[ThresholdGoal] = Field(default_factory=list, max_length=60)
    look_back: str = Field(default="", max_length=2000)
    celebrated: bool = False
    # The comparison at the fork (PL-14): the values the learner weighs options by, how each option fits each one,
    # their notes and what it takes to get in, by option id (TR-21, TR-22).
    values: list[str] = Field(default_factory=list, max_length=6)
    ratings: dict[str, dict[str, Literal["fits", "partly", "not"]]] = Field(default_factory=dict)
    notes: dict[str, str] = Field(default_factory=dict)
    getting_in: dict[str, str] = Field(default_factory=dict)


# Request bodies

class CheckInBody(BaseModel):
    mood: Mood
    note: str = Field(default="", max_length=500)


class QuestionBody(BaseModel):
    text: str = Field(min_length=1, max_length=300)
    suggested: bool = False


class AnswerBody(BaseModel):
    text: str | None = Field(default=None, min_length=1, max_length=300)
    answer: str | None = Field(default=None, max_length=1000)
    attached: Attached | None = None
    detach: bool = False


class SectionBody(BaseModel):
    section: Section


class OpenAtBody(BaseModel):
    section: Literal["valuing", "execution"]


class ExplainedBody(BaseModel):
    section: Section | Literal["threshold"]


class ChoiceBody(BaseModel):
    choice: str = Field(max_length=40)
    backup: str | None = Field(default=None, max_length=40)


class SetAsideBody(BaseModel):
    option: str = Field(max_length=40)
    reason: str | None = Field(default=None, max_length=200)


class GoalBody(BaseModel):
    goal_uuid: str = Field(max_length=80)
    option: str | None = Field(default=None, max_length=40)


class LookBackBody(BaseModel):
    look_back: str | None = Field(default=None, max_length=2000)
    celebrated: bool | None = None


def _now() -> str:
    return datetime.now(UTC).isoformat()


def _document(db: Session, user_id: int) -> dict:
    from src.services import experiences

    plan = db.exec(select(LifePlan).where(LifePlan.user_id == user_id)).first()
    return experiences.filled(db, user_id, plan.document) if plan else {}  # what each phase holds comes from experiences (PL-15)


def _phase(document: dict, phase_id: str) -> dict:
    """TR-01: a phase has one threshold. A skip is never a phase, so it has none."""
    phase = next((p for p in document.get("phases") or [] if p.get("id") == phase_id), None)
    if not phase or phase.get("pass"):
        raise HTTPException(status_code=404, detail={"message": "That phase isn't on your map."})
    return phase


def options(document: dict, phase_id: str) -> list[dict]:
    """The phases that can come next (TR-10), in map order: the learner's ranking first, then the order on the map.
    A skip after the phase leads through to the phases after it."""
    phases = document.get("phases") or []
    found: list[dict] = []
    seen: set[str] = set()

    def after(pid: str, depth: int = 0) -> None:
        for p in phases:
            if pid in (p.get("after") or []) and p.get("id") not in seen and depth < 8:
                seen.add(p["id"])
                if p.get("pass"):
                    after(p["id"], depth + 1)
                else:
                    found.append(p)

    after(phase_id)
    order = {p["id"]: i for i, p in enumerate(found)}
    return sorted(found, key=lambda p: (p.get("rank") if p.get("rank") is not None else 1000, order[p["id"]]))


def _row(db: Session, user_id: int, phase_id: str) -> PhaseThreshold | None:
    return db.exec(select(PhaseThreshold).where(PhaseThreshold.user_id == user_id, PhaseThreshold.phase_id == phase_id)).first()


def _data(row: PhaseThreshold | None) -> ThresholdData:
    data = ThresholdData.model_validate(row.data if row else {})
    if "communication" not in data.unlocked:
        data.unlocked.insert(0, "communication")
    return data


def _ready(data: ThresholdData, option_count: int) -> dict[str, bool]:
    """TR-03: whether the section before has enough for each section to unlock."""
    answered = sum(1 for q in data.questions if q.answer.strip())
    return {
        "communication": True,
        "analysis": len(data.check_ins) >= 1,
        "synthesis": answered >= ANSWERED_FOR_SYNTHESIS,
        "valuing": option_count >= OPTIONS_FOR_VALUING,
        "execution": data.choice is not None,
    }


def _view(data: ThresholdData, document: dict, phase: dict, *, own: bool) -> dict:
    opts = options(document, phase["id"])
    ready = _ready(data, len(opts))
    furthest = max(SECTIONS.index(s) for s in data.unlocked)
    nxt = SECTIONS[furthest + 1] if furthest + 1 < len(SECTIONS) else None
    ids = {o["id"] for o in opts}
    view = {
        "phase_id": phase["id"],
        "phase_title": phase.get("title") or "",
        "check_ins": sorted((c.model_dump() for c in data.check_ins), key=lambda c: c["on"]),
        "questions": [q.model_dump() for q in data.questions],
        "unlocked": [s for s in SECTIONS if s in data.unlocked],
        "section": SECTIONS[furthest],
        "next": nxt,
        "can_unlock": bool(nxt and ready[nxt]),
        "explained": data.explained,
        "options": [{"id": o["id"], "title": o.get("title") or "", "rank": o.get("rank"), "set_aside": data.set_aside.get(o["id"])} for o in opts],
        "choice": data.choice if data.choice in ids else None,
        "backup": data.backup if data.backup in ids else None,
        "chosen_on": data.chosen_on,
        # TR-17: goals added for an option that is no longer the choice are flagged, never removed.
        "goals": [{**g.model_dump(), "flagged": bool(g.option and data.choice and g.option != data.choice)} for g in data.goals],
        "look_back": data.look_back,
        "celebrated": data.celebrated,
        # TR-08: what the phase is missing, asked as questions from the phase until it's filled in.
        "from_phase": threshold_questions.from_phase(phase),
        "values": data.values,
        "ratings": {k: v for k, v in data.ratings.items() if k in ids},
        "notes": {k: v for k, v in data.notes.items() if k in ids},
        "getting_in": {k: v for k, v in data.getting_in.items() if k in ids},
    }
    if own:
        view["suggested"] = threshold_questions.suggested(phase, opts, [q.text for q in data.questions])
    return view


def get(db: Session, user: PublicUser, phase_id: str) -> dict:
    document = _document(db, int(user.id))  # type: ignore[arg-type]
    phase = _phase(document, phase_id)
    return _own(db, user, _data(_row(db, int(user.id), phase_id)), document, phase)  # type: ignore[arg-type]


def _own(db: Session, user: PublicUser, data: ThresholdData, document: dict, phase: dict) -> dict:
    """The learner's own view, with what the app knows about them for the comparison (TR-21)."""
    from src.services.life_plans.threshold_compare import about_me

    return _view(data, document, phase, own=True) | {"me": about_me(db, user)}


def shared(db: Session, viewer: PublicUser, user_uuid: str, phase_id: str) -> dict:
    """TR-18: someone's threshold, read-only, only when they share their phases with this person. Anyone else,
    staff of their organization included, gets the same not found as for a threshold that doesn't exist."""
    from src.services.portfolio_people import shares_plans

    owner = db.exec(select(User).where(User.user_uuid == user_uuid)).first()
    if not owner or not shares_plans(db, int(owner.id), int(viewer.id)):  # type: ignore[arg-type]
        raise HTTPException(status_code=404, detail={"message": "Threshold not found"})
    document = _document(db, int(owner.id))  # type: ignore[arg-type]
    phase = _phase(document, phase_id)
    view = _view(_data(_row(db, int(owner.id), phase_id)), document, phase, own=False)  # type: ignore[arg-type]
    # DEV-362: the learner's goals stay theirs. Sharing phases never lets this person read them, so the threshold's
    # goals are left out rather than shown as nameless rows (no names, ids or progress, nothing to widen access).
    view["goals"] = []
    return view


def _change(db: Session, user: PublicUser, phase_id: str, apply) -> dict:
    user_id = int(user.id)  # type: ignore[arg-type]
    document = _document(db, user_id)
    phase = _phase(document, phase_id)
    row = _row(db, user_id, phase_id)
    data = _data(row)
    apply(data, document, phase)
    if row is None:
        row = PhaseThreshold(user_id=user_id, phase_id=phase_id, data={}, creation_date=_now())
    row.data = data.model_dump(mode="json")
    row.update_date = _now()
    db.add(row)
    db.commit()
    return _own(db, user, data, document, phase)


def _question(data: ThresholdData, question_id: str) -> Question:
    found = next((q for q in data.questions if q.id == question_id), None)
    if not found:
        raise HTTPException(status_code=404, detail={"message": "That question is gone."})
    return found


def _option_ids(document: dict, phase: dict) -> set[str]:
    return {o["id"] for o in options(document, phase["id"])}


def check_in(db: Session, user: PublicUser, phase_id: str, body: CheckInBody) -> dict:
    """TR-06: a mood any day, with a short note if they want."""
    def apply(data: ThresholdData, *_):
        data.check_ins.append(CheckIn(id=f"ci_{uuid4().hex[:12]}", mood=body.mood, note=body.note.strip(), on=_now()))
    return _change(db, user, phase_id, apply)


def add_question(db: Session, user: PublicUser, phase_id: str, body: QuestionBody) -> dict:
    """TR-07, TR-09: a question of their own, or a suggested one added in one step."""
    def apply(data: ThresholdData, *_):
        text = body.text.strip()
        if any(q.text.strip().lower() == text.lower() for q in data.questions):
            return
        data.questions.append(Question(id=f"q_{uuid4().hex[:12]}", text=text, suggested=body.suggested, added=_now()))
    return _change(db, user, phase_id, apply)


def answer_question(db: Session, user: PublicUser, phase_id: str, question_id: str, body: AnswerBody) -> dict:
    """TR-07: a short typed answer, with a resource or an insight attached if they want."""
    def apply(data: ThresholdData, *_):
        question = _question(data, question_id)
        if body.text is not None:
            question.text = body.text.strip()
        if body.answer is not None:
            question.answer = body.answer.strip()
        if body.attached is not None:
            question.attached = body.attached
        if body.detach:
            question.attached = None
    return _change(db, user, phase_id, apply)


def remove_question(db: Session, user: PublicUser, phase_id: str, question_id: str) -> dict:
    def apply(data: ThresholdData, *_):
        gone = _question(data, question_id)
        data.questions = [q for q in data.questions if q.id != gone.id]
    return _change(db, user, phase_id, apply)


def unlock(db: Session, user: PublicUser, phase_id: str, body: SectionBody) -> dict:
    """TR-03: only the next section, and only once the one before it has enough."""
    def apply(data: ThresholdData, document: dict, phase: dict):
        if body.section in data.unlocked:
            return
        furthest = max(SECTIONS.index(s) for s in data.unlocked)
        if SECTIONS.index(body.section) != furthest + 1:
            raise HTTPException(status_code=409, detail={"message": "Unlock the sections before it first."})
        if not _ready(data, len(_option_ids(document, phase)))[body.section]:
            raise HTTPException(status_code=409, detail={"message": "The section before it needs a little more first."})
        data.unlocked.append(body.section)
    return _change(db, user, phase_id, apply)


def open_at(db: Session, user: PublicUser, phase_id: str, body: OpenAtBody) -> dict:
    """TR-16: an urgent change opens straight at Valuing or Execution; the sections before it unlock with it."""
    def apply(data: ThresholdData, *_):
        upto = SECTIONS.index(body.section)
        data.unlocked = [s for s in SECTIONS if SECTIONS.index(s) <= upto or s in data.unlocked]
    return _change(db, user, phase_id, apply)


def explained(db: Session, user: PublicUser, phase_id: str, body: ExplainedBody) -> dict:
    """TR-05: the explainer opens by itself only the first time; this remembers it was seen."""
    def apply(data: ThresholdData, *_):
        if body.section not in data.explained:
            data.explained.append(body.section)
    return _change(db, user, phase_id, apply)


def choose(db: Session, user: PublicUser, phase_id: str, body: ChoiceBody) -> dict:
    """TR-23, TR-11: choose one option, with an optional backup; it finishes Valuing. TR-17: choosing again keeps
    everything."""
    def apply(data: ThresholdData, document: dict, phase: dict):
        ids = _option_ids(document, phase)
        if body.choice not in ids or (body.backup is not None and (body.backup not in ids or body.backup == body.choice)):
            raise HTTPException(status_code=422, detail={"message": "Choose from the options after this phase."})
        data.choice, data.backup, data.chosen_on = body.choice, body.backup, _now()
        data.set_aside.pop(body.choice, None)
    return _change(db, user, phase_id, apply)


def set_aside(db: Session, user: PublicUser, phase_id: str, body: SetAsideBody) -> dict:
    """TR-10: an option set aside shows why; a reason of None brings it back."""
    def apply(data: ThresholdData, document: dict, phase: dict):
        if body.option not in _option_ids(document, phase):
            raise HTTPException(status_code=422, detail={"message": "That option isn't after this phase."})
        if body.reason is None:
            data.set_aside.pop(body.option, None)
        else:
            data.set_aside[body.option] = body.reason.strip()
    return _change(db, user, phase_id, apply)


def add_goal(db: Session, user: PublicUser, phase_id: str, body: GoalBody) -> dict:
    """TR-12: a goal of the learner's own to finish before the move."""
    from src.db.goals import Goal

    goal = db.exec(select(Goal).where(Goal.goal_uuid == body.goal_uuid)).first()
    if not goal or goal.subject_user_id != user.id:
        raise HTTPException(status_code=404, detail={"message": "Goal not found"})

    def apply(data: ThresholdData, document: dict, phase: dict):
        if body.option is not None and body.option not in _option_ids(document, phase):
            raise HTTPException(status_code=422, detail={"message": "That option isn't after this phase."})
        if not any(g.goal_uuid == body.goal_uuid for g in data.goals):
            data.goals.append(ThresholdGoal(goal_uuid=body.goal_uuid, option=body.option))
    return _change(db, user, phase_id, apply)


def remove_goal(db: Session, user: PublicUser, phase_id: str, goal_uuid: str) -> dict:
    def apply(data: ThresholdData, *_):
        data.goals = [g for g in data.goals if g.goal_uuid != goal_uuid]
    return _change(db, user, phase_id, apply)


def look_back(db: Session, user: PublicUser, phase_id: str, body: LookBackBody) -> dict:
    """TR-14: the celebration is shown once; then the learner looks back on what helped."""
    def apply(data: ThresholdData, *_):
        if body.look_back is not None:
            data.look_back = body.look_back.strip()
        if body.celebrated is not None:
            data.celebrated = body.celebrated
    return _change(db, user, phase_id, apply)


def markers(db: Session, user_id: int) -> dict[str, str]:
    """TR-20: the section each phase's threshold is in, for the map's branch markers."""
    rows = db.exec(select(PhaseThreshold).where(PhaseThreshold.user_id == user_id)).all()
    return {row.phase_id: SECTIONS[max(SECTIONS.index(s) for s in _data(row).unlocked)] for row in rows}
