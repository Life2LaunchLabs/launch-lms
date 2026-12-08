"""Welcome (GS-1 on the coach activity engine): a new learner's first chat with Coach, played outside any plan.

After Create account the learner meets Coach in one thread, like any coach activity (CO-8): it asks what to call them,
where they are in life and the biggest thing on their mind (CH-02). Every question has choices and takes a typed
answer, and typing anything else gets an answer from Coach (CH-03). Each question can be skipped (CH-07). The thread
lives on the account (``User.details["welcome"]``) because there is no plan yet.

It ends on the first phase and the starter plan the answers lead to. Nothing about the phase is assumed: its name, when
it starts, how long it lasts and what they're doing in it are shown filled in, to keep with Looks good or change
(Henry, 2026-12-08). Every starter plan opens with a Welcome step that is already done for a learner who has a first
phase (goals/welcome_step.py).
"""

from __future__ import annotations

from copy import deepcopy
from datetime import UTC, datetime
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, Field
from sqlmodel import Session, select

from src.db.life_plans import LifePlan
from src.db.users import PublicUser, User
from src.services.coach import activity_side as side
from src.services.coach import activity_thread as thread
from src.services.coach.activity_script import validate_script
from src.services.goals import coach_onboarding as onboarding

KEY = "welcome"
NAME, PHASE, GOAL = "name", "phase", "goal"
NOT_SURE = "Not sure yet"
SKIPPED = "Skip for now"
TITLE = "Welcome"

# How long a first phase is suggested to last, by where they are; always shown to change (never assumed).
SUGGESTED_MONTHS = {"middle": 12, "high": 12, "college": 24, "working": 12, "other": 12}

BRIEF = (
    "This is a new learner's first minutes in Life2Launch, right after they made an account. You're welcoming them. "
    "You ask three things, one at a time: what to call them, where they are in life, and the biggest thing on their "
    "mind. Their answers make their first phase and pick a starter plan for it. If they ask why you're asking: so their "
    "first plan is about what they actually came for, and they can change it or add more any time. If they ask what "
    "Life2Launch is: it helps them figure out what's next and make a plan for it, with Coach to help. Keep replies to "
    "one or two short sentences, then bring them back to the question."
)

Action = Literal["start", "next", "answer", "done", "show", "say", "retry", "skip", "back", "pass", "reopen", "wrap"]


class WelcomeAction(BaseModel):
    action: Action
    beat_id: str | None = Field(default=None, max_length=64)
    value: object = None
    text: str | None = Field(default=None, max_length=1000)


class PhaseActivity(BaseModel):
    kind: Literal["learning", "working", "looking", "caring", "gap", "other"]
    level: Literal["middle", "high", "ged", "trade", "cc", "uni", "grad"] | None = None


class WelcomeFinish(BaseModel):
    """What the learner kept or changed on the ending: their first phase as they want it, and the plan for it."""
    phase_title: str = Field(min_length=1, max_length=120)
    starts: str = Field(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")
    months: int = Field(ge=1, le=120)
    activity: PhaseActivity | None = None
    # A goal choice picked from Show me other plans, in place of the answer in the chat.
    goal: str | None = Field(default=None, max_length=40)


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


def script_for(user, answers: dict) -> dict:
    """The Welcome script for this learner: their names on the first card, the goal choices for the phase they gave."""
    names = name_choices(user)
    name = _said_name(answers, user)
    phase_key, phase_text = _phase_of(answers.get(PHASE))
    goals = [label for _, label, _ in onboarding.PHASES[phase_key or "other"]["goals"]]
    phase_said = phase_text or (onboarding.PHASES[phase_key]["label"] if phase_key else "")
    name_card = ({"type": "pick_one", "choices": names, "own_options": True, "reacts": False} if len(names) >= 2
                 else {"type": "own_words", "length": "word", "ask_again": False, "reacts": False})
    return validate_script({
        "coach": {"brief": BRIEF, "side_questions": "brief_return", "cheers": "at_most_one", "quiet": "wait",
                  "draws_on": {"name_school": True, "plan_answers": False, "told_before": False}},
        "beats": [
            {"id": NAME, "kind": "ask", "title": "What to call them",
             "lines": ["Hey, I'm Coach! I help you figure out what's next, then make a plan for it.", "What should I call you?"],
             "card": name_card},
            {"id": PHASE, "kind": "ask", "title": "Where they are in life",
             "lines": [f"Nice to meet you, {name}! Where are you at right now?" if name else "Nice to meet you! Where are you at right now?"],
             "card": {"type": "pick_one", "choices": [phase_label(key) for key in onboarding.PHASES if key != "other"],
                      "own_options": True, "reacts": False}},
            {"id": GOAL, "kind": "ask", "title": "The biggest thing on their mind",
             "lines": [f"{phase_said}, nice. What's the biggest thing on your mind?" if phase_said else "What's the biggest thing on your mind?"],
             "card": {"type": "pick_one", "choices": [*goals, NOT_SURE], "own_options": True, "reacts": False}},
        ],
    })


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


def ending(db: Session, state: dict) -> dict:
    """The first phase as suggested, every field shown to keep or change, and the plan the answers lead to (CH-06)."""
    preview = onboarding.preview(db, answers_of(state))
    key = preview["phase_key"]
    group = onboarding.PHASES.get(key or "") or {}
    return {
        **preview,
        "phase": {"title": preview["phase_title"], "starts": datetime.now(UTC).strftime("%Y-%m"),
                  "months": SUGGESTED_MONTHS.get(key or "other", 12), "activity": group.get("activity")},
        "other_goals": [{"key": choice, "label": label} for choice, label, _ in group.get("goals", [])] if key else [],
    }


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
        "ending": ending(db, state) if state and state.get("finished") else None,
    }


def view(db: Session, current_user: PublicUser) -> dict:
    user = _user(db, current_user)
    state = _stored(user).get("state")
    return _view(db, user, script_for(user, (state or {}).get("answers", {})), state)


def _pass(script: dict, state: dict) -> dict:
    """Skip this question (CH-07): it keeps no answer, and its default is used."""
    beat = thread.current(script, state)
    if beat is None or beat["kind"] != "ask":
        raise HTTPException(status_code=409, detail="There's no question to skip")
    state.get("answers", {}).pop(beat["id"], None)
    thread.push(state, kind="learner", text=SKIPPED)
    return thread.enter(script, state, state["at"] + 1)


def _reopen(script: dict, state: dict) -> dict:
    """Change something from the ending: back to the last question, every answer kept."""
    if not state.get("finished"):
        raise HTTPException(status_code=409, detail="Welcome isn't finished")
    return thread.enter(script, state, thread.beat_by_id(script, GOAL)[0])  # type: ignore[index]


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
    elif body.action == "reopen":
        state = _reopen(script, state)
    elif body.action == "wrap":
        # Skip the rest and finish (CH-07): straight to the ending, with what they've answered.
        state = thread.enter(script, state, len(script["beats"]))
    elif body.action == "say":
        if not (body.text or "").strip():
            raise HTTPException(status_code=422, detail="Write a message")
        state = await say(db, int(user.id), script, state, body.text.strip())  # type: ignore[arg-type]
    _keep(db, user, state)
    db.commit()
    db.refresh(user)
    return _view(db, user, script_for(user, state.get("answers", {})), state)


def finish(db: Session, current_user: PublicUser, body: WelcomeFinish) -> dict:
    """Make the first phase as the learner kept or changed it, and drop the starter plan into it (CH-04 to CH-08)."""
    user = _user(db, current_user)
    state = _stored(user).get("state") or {}
    answers = answers_of(state, body.goal)
    answers.confirmed = True
    answers.phase_title = body.phase_title.strip()
    answers.starts = body.starts
    answers.months = body.months
    answers.activity = body.activity.model_dump(exclude_none=True) if body.activity else None
    return onboarding.finish(db, current_user, answers)
