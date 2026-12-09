"""Welcome (GS-1 on the coach activity engine): a new learner's first chat with Coach, played outside any plan.

After Create account the learner meets Coach in one thread, like any coach activity (CO-8): it asks what to call them,
where they are in life and the biggest thing on their mind (CH-02). Every question has choices and takes a typed
answer, and typing anything else gets an answer from Coach (CH-03). Each question can be skipped (CH-07). The thread
lives on the account (``User.details["welcome"]``) because there is no plan yet.

Two cards of Welcome's own come down in the thread, one at a time (Henry, 2026-12-08): after the phase question, the
current phase as a card to keep or change (name, start, length, what they're doing; nothing assumed), and after the
goal question, the starter plan it leads to, to keep or swap. Moments between them say why: what a phase is, and
that the plan comes next. Finishing lands on the phase page. Every starter plan opens with a Welcome step that is
already done for a learner who has a first phase (goals/welcome_step.py).
"""

from __future__ import annotations

from copy import deepcopy
from datetime import UTC, datetime
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, Field, ValidationError
from sqlmodel import Session, select

from src.db.life_plans import LifePlan
from src.db.users import PublicUser, User
from src.services.coach import activity_side as side
from src.services.coach import activity_thread as thread
from src.services.coach.activity_script import validate_script
from src.services.goals import coach_onboarding as onboarding

KEY = "welcome"
NAME, PHASE, GOAL = "name", "phase", "goal"
# Welcome's own cards (card type "host"): the web draws them, the answers are checked here.
PHASE_CARD, PLAN_CARD = "phase_card", "plan_card"
HOST_CARDS = (PHASE_CARD, PLAN_CARD)
NOT_SURE = "Not sure yet"
SKIPPED = "Skip for now"
TITLE = "Welcome"

# How long a first phase is suggested to last, by where they are; always shown to change (never assumed).
SUGGESTED_MONTHS = {"middle": 12, "high": 12, "college": 24, "working": 12, "other": 12}

BRIEF = (
    "This is a new learner's first minutes in Life2Launch, right after they made an account. You're welcoming them. "
    "You ask three things, one at a time: what to call them, where they are in life, and the biggest thing on their "
    "mind. Their answers make their first phase (a chapter of their life, like high school or a first job; their plans "
    "live in it) and pick a starter plan for it. They check both on a card and can change anything. If they ask why you're asking: so their "
    "first plan is about what they actually came for, and they can change it or add more any time. If they ask what "
    "Life2Launch is: it helps them figure out what's next and make a plan for it, with Coach to help. Keep replies to "
    "one or two short sentences, then bring them back to the question."
)

Action = Literal["start", "next", "answer", "done", "show", "say", "retry", "skip", "back", "pass", "wrap"]


class WelcomeAction(BaseModel):
    action: Action
    beat_id: str | None = Field(default=None, max_length=64)
    value: object = None
    text: str | None = Field(default=None, max_length=1000)


class PhaseActivity(BaseModel):
    kind: Literal["learning", "working", "looking", "caring", "gap", "other"]
    level: Literal["middle", "high", "ged", "trade", "cc", "uni", "grad"] | None = None


class PhaseCardValue(BaseModel):
    """The current-phase card as the learner kept or changed it."""
    title: str = Field(min_length=1, max_length=120)
    starts: str = Field(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")
    months: int = Field(ge=1, le=120)
    activity: PhaseActivity | None = None


class PlanCardValue(BaseModel):
    """The plan card: the goal choice whose starter plan they keep (another one picked on the card, or the answer)."""
    goal: str | None = Field(default=None, max_length=40)
    kept: Literal[True] = True


# The script ---------------------------------------------------------------------------------------------------------

def _first(text: str | None) -> str:
    words = (text or "").split()
    return words[0] if words else ""


def name_choices(user: User | PublicUser | None) -> list[str]:
    """The names already on the account, short first, at most three (CH-03)."""
    if user is None:
        return []
    first = _first(user.preferred_name) or _first(user.first_name)
    full = " ".join(part.strip() for part in (user.first_name or "", user.last_name or "") if part and part.strip())
    seen: set[str] = set()
    names = []
    for name in (first, full, (user.username or "").strip()):
        if name and name.lower() not in seen and len(name) <= 80:
            seen.add(name.lower())
            names.append(name)
    return names[:3]


def phase_label(key: str) -> str:
    phase = onboarding.PHASES[key]
    return f"{phase['label']}, at school or home" if phase["detail"] else phase["label"]


def _phase_of(value) -> tuple[str | None, str | None]:
    """The phase key and typed text for the phase card's answer."""
    if not isinstance(value, str) or not value.strip() or value == SKIPPED:
        return None, None
    for key in onboarding.PHASES:
        if key != "other" and value in (phase_label(key), onboarding.PHASES[key]["label"]):
            return key, None
    return "other", value.strip()[:120]


def _goal_of(phase_key: str | None, value) -> tuple[str | None, str | None]:
    if not isinstance(value, str) or not value.strip() or value == SKIPPED:
        return None, None
    if value == NOT_SURE:
        return "not_sure", None
    for choice, label, _ in onboarding.PHASES[phase_key or "other"]["goals"]:
        if value == label:
            return choice, None
    return None, value.strip()[:200]


def _said_name(answers: dict, user) -> str:
    name = answers.get(NAME)
    return _first(name) if isinstance(name, str) and name.strip() else ""


def _host_beat(beat_id: str, title: str, lines: list[str]) -> dict:
    return {"id": beat_id, "kind": "ask", "title": title, "lines": lines, "lines_after": [],
            "card": {"type": "host", "host": beat_id, "choices": [], "coach_can_fill": False, "own_options": False, "reacts": False}}


def script_for(user, answers: dict) -> dict:
    """The Welcome script for this learner: their names on the first card, the goal choices for the phase they gave,
    and the phase and plan cards after the questions that make them."""
    names = name_choices(user)
    name = _said_name(answers, user)
    phase_key, phase_text = _phase_of(answers.get(PHASE))
    goals = [label for _, label, _ in onboarding.PHASES[phase_key or "other"]["goals"]]
    phase_said = phase_text or (onboarding.PHASES[phase_key]["label"] if phase_key else "")
    name_card = ({"type": "pick_one", "choices": names, "own_options": True, "reacts": False} if len(names) >= 2
                 else {"type": "own_words", "length": "word", "ask_again": False, "reacts": False})
    script = validate_script({
        "coach": {"brief": BRIEF, "side_questions": "brief_return", "cheers": "at_most_one", "quiet": "wait",
                  "draws_on": {"name_school": True, "plan_answers": False, "told_before": False}},
        "beats": [
            {"id": NAME, "kind": "ask", "title": "What to call them",
             "lines": ["Hey, I'm Coach! I help you figure out what's next, then make a plan for it.", "What should I call you?"],
             "card": name_card},
            {"id": "about_phases", "kind": "moment", "title": "Why a phase", "moment": "start", "style": "coach", "face": "cheer",
             "heading": f"Nice to meet you, {name}!" if name else "Nice to meet you!",
             "says": "First, let's set up your current life phase. A phase is a chapter of your life, like high school or "
                     "a first job. Your plans live inside it, so we start there.",
             "button": "Let's do it"},
            {"id": PHASE, "kind": "ask", "title": "Where they are in life", "lines": ["Where are you at right now?"],
             "card": {"type": "pick_one", "choices": [phase_label(key) for key in onboarding.PHASES if key != "other"],
                      "own_options": True, "reacts": False}},
            {"id": "about_goals", "kind": "moment", "title": "Phase done, now a goal", "moment": "celebrate", "style": "plain", "face": "cheer",
             "heading": "Your phase is set",
             "says": "Next, your first goal in it. Tell me what's on your mind and I'll find a plan that gets you there, one step at a time.",
             "button": "Keep going"},
            {"id": GOAL, "kind": "ask", "title": "The biggest thing on their mind",
             "lines": ["What's the biggest thing on your mind right now?"],
             "card": {"type": "pick_one", "choices": [*goals, NOT_SURE], "own_options": True, "reacts": False}},
            {"id": "all_set", "kind": "moment", "title": "All set", "moment": "end", "style": "coach", "face": "cheer",
             "heading": f"You're all set, {name}!" if name else "You're all set!",
             "says": "Your phase and your first plan are ready. Let's go see them.", "button": "Show me my phase"},
        ],
    })
    beats = script["beats"]
    beats.insert(3, _host_beat(PHASE_CARD, "Their current phase", [
        f"{phase_said}, got it. Here's your current phase. Change anything that isn't right." if phase_said
        else "Here's your current phase. Change anything that isn't right."]))
    beats.insert(6, _host_beat(PLAN_CARD, "Their first plan", ["Here's a plan for that. Keep it, or pick another."]))
    return script


# Where the thread is kept ---------------------------------------------------------------------------------------------

def _user(db: Session, current_user: PublicUser) -> User:
    user = db.get(User, current_user.id)
    if user is None:
        raise HTTPException(status_code=404, detail="User not found")
    return user


def _stored(user: User) -> dict:
    details = user.details if isinstance(user.details, dict) else {}
    kept = details.get(KEY)
    return kept if isinstance(kept, dict) else {}


def _keep(db: Session, user: User, state: dict) -> None:
    details = dict(user.details) if isinstance(user.details, dict) else {}
    details[KEY] = {**_stored(user), "state": state}
    user.details = details  # a new dict, so the JSON column sees the change
    db.add(user)


def has_first_phase(db: Session, user_id: int) -> bool:
    """Welcomed: they have a first phase (made by Welcome, or before it, by the old onboarding or by hand)."""
    plan = db.exec(select(LifePlan).where(LifePlan.user_id == user_id)).first()
    return bool(plan and (plan.document or {}).get("phases"))


# What the answers lead to ---------------------------------------------------------------------------------------------

def answers_of(state: dict, goal_override: str | None = None) -> onboarding.OnboardingAnswers:
    answers = state.get("answers", {}) if state else {}
    phase_key, phase_text = _phase_of(answers.get(PHASE))
    goal, goal_text = (goal_override, None) if goal_override else _goal_of(phase_key, answers.get(GOAL))
    name = answers.get(NAME)
    return onboarding.OnboardingAnswers(name=name.strip()[:80] if isinstance(name, str) and name.strip() else None,
                                        phase=phase_key, phase_text=phase_text, goal=goal, goal_text=goal_text)


def _reached(script: dict, state: dict | None, beat_id: str) -> bool:
    found = thread.beat_by_id(script, beat_id)
    return bool(state and found and (state.get("finished") or state.get("at", 0) >= found[0]))


def cards(db: Session, script: dict, state: dict | None) -> dict:
    """What Welcome's own cards suggest, once the thread reaches them: the phase as the answers make it, every field
    shown to keep or change (nothing assumed), and the starter plan the goal answer leads to, with the phase's other
    goals to swap it for (CH-06)."""
    out: dict = {"phase": None, "plan": None}
    if not _reached(script, state, PHASE_CARD):
        return out
    preview = onboarding.preview(db, answers_of(state))  # type: ignore[arg-type]
    key = preview["phase_key"]
    group = onboarding.PHASES.get(key or "") or {}
    out["phase"] = {"title": preview["phase_title"], "starts": datetime.now(UTC).strftime("%Y-%m"),
                    "months": SUGGESTED_MONTHS.get(key or "other", 12), "activity": group.get("activity"), "phase_key": key}
    if _reached(script, state, PLAN_CARD):
        out["plan"] = {**preview, "goal": answers_of(state).goal,  # type: ignore[arg-type]
                       "other_goals": [{"key": choice, "label": label} for choice, label, _ in group.get("goals", [])] if key else []}
    return out


# The thread -----------------------------------------------------------------------------------------------------------

def _view(db: Session, user: User, script: dict, state: dict | None) -> dict:
    return {
        "goal": {"goal_uuid": "", "title": ""},
        "step": {"step_uuid": "", "title": TITLE},
        "activity": {"activity_uuid": KEY, "title": TITLE},
        "script": thread.learner_script(script),
        "state": {**state, "progress": thread.progress(script, state)} if state else None,
        "result": None,
        "can_play": True,
        "learner_name": _first(user.preferred_name) or _first(user.first_name),
        "welcomed": has_first_phase(db, int(user.id)),  # type: ignore[arg-type]
        "cards": cards(db, script, state),
    }


def view(db: Session, current_user: PublicUser) -> dict:
    user = _user(db, current_user)
    state = _stored(user).get("state")
    return _view(db, user, script_for(user, (state or {}).get("answers", {})), state)


def _pass(script: dict, state: dict) -> dict:
    """Skip this question (CH-07): it keeps no answer, and its default is used."""
    beat = thread.current(script, state)
    if beat is None or beat["kind"] != "ask" or beat["id"] in HOST_CARDS:
        raise HTTPException(status_code=409, detail="There's no question to skip")
    state.get("answers", {}).pop(beat["id"], None)
    thread.push(state, kind="learner", text=SKIPPED)
    return thread.enter(script, state, state["at"] + 1)


def _wrap(script: dict, state: dict) -> dict:
    """Skip the rest and finish (CH-07): on to the phase card, then the plan card, unless already kept. Nothing about
    them is assumed, so they're always shown."""
    for beat_id in HOST_CARDS:
        index, _ = thread.beat_by_id(script, beat_id)  # type: ignore[misc]
        if beat_id not in state.get("answers", {}):
            current = thread.current(script, state)
            if current and current["id"] == beat_id:
                return state
            return thread.enter(script, state, index)
    return thread.enter(script, state, len(script["beats"]))


def _host_answer(script: dict, state: dict, beat_id: str, value) -> dict:
    """An answer on Welcome's own cards, checked as the card's kind of value."""
    if not thread.shown(state, beat_id):
        raise HTTPException(status_code=422, detail="That card isn't in this chat")
    model = PhaseCardValue if beat_id == PHASE_CARD else PlanCardValue
    try:
        kept = model.model_validate(value)
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail="That doesn't fit this card") from exc
    if isinstance(kept, PlanCardValue) and kept.goal:
        key, _ = _phase_of(state.get("answers", {}).get(PHASE))
        allowed = {choice for choice, _, _ in (onboarding.PHASES.get(key or "") or {}).get("goals", [])} | {"not_sure"}
        if kept.goal not in allowed:
            raise HTTPException(status_code=422, detail="That plan isn't one of the choices")
    state.setdefault("answers", {})[beat_id] = kept.model_dump(mode="json", exclude_none=True)
    return state


async def act(db: Session, current_user: PublicUser, body: WelcomeAction) -> dict:
    """One thing the learner does in their Welcome thread. Only the learner themselves, signed in."""
    from src.services.coach.activity_runs import say

    user = _user(db, current_user)
    # A copy: changed in place, the account's JSON would look unchanged and never be saved.
    state = deepcopy(_stored(user).get("state"))
    script = script_for(user, (state or {}).get("answers", {}))
    if state is None or body.action == "start":
        state = state or thread.fresh(script)
    elif body.action == "next":
        state = thread.next_beat(script, state, body.text)
    elif body.action == "answer" and body.beat_id in HOST_CARDS:
        state = _host_answer(script, state, body.beat_id or "", body.value)
    elif body.action == "answer":
        state = thread.answer(script, state, body.beat_id or "", body.value)
    elif body.action == "done":
        # The next beat's lines use this answer (their name, their phase), so read the script again with it.
        state, _ = thread.done(script_for(user, state.get("answers", {})), state, body.beat_id or "")
    elif body.action == "show":
        state = thread.show_again(script, state, body.beat_id or "")
    elif body.action == "retry":
        state = await say(db, int(user.id), script, state, side.take_failure(state), again=True)  # type: ignore[arg-type]
    elif body.action == "skip":
        state = side.skip(script, state)
    elif body.action == "back":
        state = side.back(script, state)
    elif body.action == "pass":
        state = _pass(script, state)
    elif body.action == "wrap":
        state = _wrap(script, state)
    elif body.action == "say":
        if not (body.text or "").strip():
            raise HTTPException(status_code=422, detail="Write a message")
        state = await say(db, int(user.id), script, state, body.text.strip())  # type: ignore[arg-type]
    _keep(db, user, state)
    db.commit()
    db.refresh(user)
    return _view(db, user, script_for(user, state.get("answers", {})), state)


def finish(db: Session, current_user: PublicUser) -> dict:
    """Make the first phase as the learner kept or changed it on its card, and drop the starter plan kept on the plan
    card into it (CH-04 to CH-08). Both cards must have been kept: nothing about them is assumed."""
    user = _user(db, current_user)
    state = _stored(user).get("state") or {}
    kept = state.get("answers", {})
    if not state.get("finished") or not all(isinstance(kept.get(beat_id), dict) for beat_id in HOST_CARDS):
        raise HTTPException(status_code=409, detail="Check your phase and plan first")
    phase = PhaseCardValue.model_validate(kept[PHASE_CARD])
    plan = PlanCardValue.model_validate(kept[PLAN_CARD])
    answers = answers_of(state, plan.goal)
    answers.confirmed = True
    answers.phase_title = phase.title.strip()
    answers.starts = phase.starts
    answers.months = phase.months
    answers.activity = phase.activity.model_dump(exclude_none=True) if phase.activity else None
    return onboarding.finish(db, current_user, answers)
