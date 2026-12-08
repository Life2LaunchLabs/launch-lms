"""Setting up a new goal as a coach activity (Henry, 2026-12-08), played outside any plan like Welcome.

Add a goal makes a draft (goals/launch.py) and opens this thread in place of the old page-by-page launch activity:
Coach asks what they want to work toward, why it matters, how big it feels, where they're starting from and how
Coach should help, with a moment between, then offers plans that fit as a card of its own (when there are any).
Every question can be skipped, and Skip to my goal finishes with what's answered. Each answer lands on the draft as
it's given, so a draft left part-way resumes; finishing makes the goal active (launch.activate) and opens it.

The thread lives on the account, by draft, because the goal can be seen by others once it's active and the chat is
the learner's own (``User.details["goal_setup"]``, private).
"""

from __future__ import annotations

from copy import deepcopy
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, Field, ValidationError
from sqlmodel import Session

from src.db.goals import Goal, GoalStatus
from src.db.users import PublicUser, User
from src.services.coach import activity_side as side
from src.services.coach import activity_thread as thread
from src.services.coach.activity_script import validate_script
from src.services.goals import launch

KEY = "goal_setup"
KEEP_DRAFTS = 5
TITLE = "New goal"
UNNAMED = "My new goal"
GOAL, WHY, SIZE, START, HELP, PLAN_CARD = "goal", "why", "size", "start", "help", "plan_card"

SIZES = {"A few weeks": "weeks", "A few months": "months", "A year or more": "year"}
STARTS = {"Just an idea": "idea", "Some steps done": "started", "Already underway": "underway"}
HELPS = {"Help me plan it": "weekly", "Check in on me": "weekly", "I'll steer": "monthly"}

BRIEF = (
    "The learner is setting up a new goal of their own. You ask, one at a time: what they want to work toward, why "
    "it matters, how big it feels, where they're starting from and how you should help, then offer plans that fit. "
    "Every question can be skipped and everything can be changed later on the goal's page. Keep replies to one or "
    "two short sentences, then bring them back to the question."
)

Action = Literal["start", "next", "answer", "done", "show", "say", "retry", "skip", "back", "pass", "wrap"]


class SetupAction(BaseModel):
    action: Action
    beat_id: str | None = Field(default=None, max_length=64)
    value: object = None
    text: str | None = Field(default=None, max_length=1000)


class PlanCardValue(BaseModel):
    """The plan card: a plan to start from, or none to start blank."""
    template_uuid: str | None = Field(default=None, max_length=120)
    kept: Literal[True] = True


# The script ---------------------------------------------------------------------------------------------------------

def _said(answers: dict, beat_id: str) -> str:
    value = answers.get(beat_id)
    return " ".join(value.split())[:200] if isinstance(value, str) else ""


def script_for(answers: dict, with_plans: bool) -> dict:
    title = _said(answers, GOAL)
    pick = {"type": "pick_one", "own_options": False, "reacts": False}
    script = validate_script({
        "coach": {"brief": BRIEF, "side_questions": "brief_return", "cheers": "at_most_one", "quiet": "wait",
                  "draws_on": {"name_school": True, "plan_answers": False, "told_before": False}},
        "beats": [
            {"id": GOAL, "kind": "ask", "title": "The goal",
             "lines": ["Let's set up your new goal. Skip anything you like; you can change it all later.", "What do you want to work toward?"],
             "card": {"type": "own_words", "length": "sentence", "ask_again": False, "reacts": False}},
            {"id": WHY, "kind": "ask", "title": "Why it matters",
             "lines": [f"{title}. I like it. Why does it matter to you?" if title else "Why does it matter to you?"],
             "card": {"type": "own_words", "length": "paragraph", "ask_again": False, "reacts": False}},
            {"id": "size_up", "kind": "moment", "title": "Three quick ones", "moment": "celebrate", "style": "plain", "face": "cheer",
             "heading": "That's worth going for",
             "says": "Three quick ones so I know how to help. Tap a choice, or tell me in your own words.", "button": "Keep going"},
            {"id": SIZE, "kind": "ask", "title": "How big", "lines": ["How big does it feel?"], "card": {**pick, "choices": list(SIZES)}},
            {"id": START, "kind": "ask", "title": "Starting point", "lines": ["Where are you starting from?"], "card": {**pick, "choices": list(STARTS)}},
            {"id": HELP, "kind": "ask", "title": "How Coach helps", "lines": ["And how should I help?"], "card": {**pick, "choices": list(HELPS)}},
            {"id": "ready", "kind": "moment", "title": "Set", "moment": "end", "style": "coach", "face": "cheer",
             "heading": "You're set!",
             "says": "Your goal is ready. Next, shape it on its page: add a first step, or plan it with me.", "button": "Open my goal"},
        ],
    })
    if with_plans:
        script["beats"].insert(6, {
            "id": PLAN_CARD, "kind": "ask", "title": "A plan to start from", "lines_after": [],
            "lines": ["These plans fit what you described. Start from one, or start blank."],
            "card": {"type": "host", "host": PLAN_CARD, "choices": [], "coach_can_fill": False, "own_options": False, "reacts": False},
        })
    return script


# Where things are kept ----------------------------------------------------------------------------------------------

def _user(db: Session, current_user: PublicUser) -> User:
    user = db.get(User, current_user.id)
    if user is None:
        raise HTTPException(status_code=404, detail="User not found")
    return user


def _threads(user: User) -> dict:
    details = user.details if isinstance(user.details, dict) else {}
    kept = details.get(KEY)
    return kept if isinstance(kept, dict) else {}


def _keep(db: Session, user: User, goal_uuid: str, state: dict | None) -> None:
    threads = {key: value for key, value in _threads(user).items() if key != goal_uuid}
    if state is not None:
        threads[goal_uuid] = state
    details = dict(user.details) if isinstance(user.details, dict) else {}
    details[KEY] = dict(list(threads.items())[-KEEP_DRAFTS:])  # the latest drafts only
    user.details = details  # a new dict, so the JSON column sees the change
    db.add(user)


def _draft(db: Session, current_user: PublicUser, goal_uuid: str) -> Goal:
    goal = launch._own_draft(db, current_user.id, goal_uuid)  # 404 for anyone but its owner
    if launch._value(goal.status) != GoalStatus.DRAFT.value:
        raise HTTPException(status_code=409, detail="This goal is already set up")
    return goal


def _apply(db: Session, goal: Goal, answers: dict) -> None:
    """Each answer lands on the draft as it's given (a skipped one leaves the field as it was)."""
    details = dict(goal.details or {})
    title = _said(answers, GOAL)
    if title:
        goal.title = title
    if isinstance(answers.get(WHY), str):
        goal.description = answers[WHY].strip()[:2000]
    for beat_id, choices, field in ((SIZE, SIZES, "size"), (START, STARTS, "starting_point")):
        if answers.get(beat_id) in choices:
            details[field] = choices[answers[beat_id]]
    if answers.get(HELP) in HELPS:
        goal.coach_cadence = HELPS[answers[HELP]]
    plan = answers.get(PLAN_CARD)
    if isinstance(plan, dict):
        if plan.get("template_uuid"):
            details["template_uuid"] = plan["template_uuid"]
        else:
            details.pop("template_uuid", None)
    goal.details = details
    goal.update_date = launch._now()
    db.add(goal)


def _plans(db: Session, current_user: PublicUser, goal: Goal) -> list[dict]:
    return launch.learner_templates(db, current_user, goal.goal_uuid)["templates"]


# The thread ---------------------------------------------------------------------------------------------------------

def _view(db: Session, current_user: PublicUser, goal: Goal, script: dict, state: dict | None) -> dict:
    found = thread.beat_by_id(script, PLAN_CARD)
    reached = bool(state and found and (state.get("finished") or state.get("at", 0) >= found[0]))
    return {
        "goal": {"goal_uuid": goal.goal_uuid, "title": ""},
        "step": {"step_uuid": "", "title": TITLE},
        "activity": {"activity_uuid": KEY, "title": TITLE},
        "script": thread.learner_script(script),
        "state": {**state, "progress": thread.progress(script, state)} if state else None,
        "result": None,
        "can_play": True,
        "cards": {"plans": _plans(db, current_user, goal) if reached else None},
    }


def _script(db: Session, goal: Goal, answers: dict) -> dict:
    return script_for(answers, bool(launch._candidates(db, goal)))


def view(db: Session, current_user: PublicUser, goal_uuid: str) -> dict:
    goal = _draft(db, current_user, goal_uuid)
    state = _threads(_user(db, current_user)).get(goal_uuid)
    return _view(db, current_user, goal, _script(db, goal, (state or {}).get("answers", {})), state)


def _plan_answer(db: Session, goal: Goal, state: dict, value) -> dict:
    if not thread.shown(state, PLAN_CARD):
        raise HTTPException(status_code=422, detail="That card isn't in this chat")
    try:
        kept = PlanCardValue.model_validate(value)
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail="That doesn't fit this card") from exc
    if kept.template_uuid and launch._template_for(db, goal, kept.template_uuid) is None:
        raise HTTPException(status_code=422, detail="That plan isn't available")
    state.setdefault("answers", {})[PLAN_CARD] = kept.model_dump(mode="json")
    return state


async def act(db: Session, current_user: PublicUser, goal_uuid: str, body: SetupAction) -> dict:
    """One thing the learner does in the setup thread of their own draft goal."""
    from src.services.coach.activity_runs import say

    user = _user(db, current_user)
    goal = _draft(db, current_user, goal_uuid)
    # A copy: changed in place, the account's JSON would look unchanged and never be saved.
    state = deepcopy(_threads(user).get(goal_uuid))
    script = _script(db, goal, (state or {}).get("answers", {}))
    if state is None or body.action == "start":
        state = state or thread.fresh(script)
    elif body.action == "next":
        state = thread.next_beat(script, state, body.text)
    elif body.action == "answer" and body.beat_id == PLAN_CARD:
        state = _plan_answer(db, goal, state, body.value)
    elif body.action == "answer":
        state = thread.answer(script, state, body.beat_id or "", body.value)
    elif body.action == "done":
        # The next line repeats their goal, so read the script again with the answer.
        state, _ = thread.done(_script(db, goal, state.get("answers", {})), state, body.beat_id or "")
    elif body.action == "show":
        state = thread.show_again(script, state, body.beat_id or "")
    elif body.action == "retry":
        state = await say(db, int(user.id), script, state, side.take_failure(state), again=True)  # type: ignore[arg-type]
    elif body.action == "skip":
        state = side.skip(script, state)
    elif body.action == "back":
        state = side.back(script, state)
    elif body.action == "pass":
        beat = thread.current(script, state)
        if beat is None or beat["kind"] != "ask":
            raise HTTPException(status_code=409, detail="There's no question to skip")
        state.get("answers", {}).pop(beat["id"], None)
        thread.push(state, kind="learner", text="Skip for now")
        state = thread.enter(script, state, state["at"] + 1)
    elif body.action == "wrap":
        # Skip to my goal: finished with what's answered.
        state = thread.enter(script, state, len(script["beats"]))
    elif body.action == "say":
        if not (body.text or "").strip():
            raise HTTPException(status_code=422, detail="Write a message")
        state = await say(db, int(user.id), script, state, body.text.strip())  # type: ignore[arg-type]
    _apply(db, goal, state.get("answers", {}))
    _keep(db, user, goal_uuid, state)
    db.commit()
    db.refresh(user)
    db.refresh(goal)
    return _view(db, current_user, goal, _script(db, goal, state.get("answers", {})), state)


def finish(db: Session, current_user: PublicUser, goal_uuid: str) -> dict:
    """The goal goes live with what was answered (a goal never named gets a name to change), and opens."""
    user = _user(db, current_user)
    goal = _draft(db, current_user, goal_uuid)
    state = _threads(user).get(goal_uuid) or {}
    _apply(db, goal, state.get("answers", {}))
    if goal.title == launch.UNNAMED_DRAFT_TITLE:
        goal.title = UNNAMED
    _keep(db, user, goal_uuid, None)
    launch.activate(db, goal, int(user.id))  # type: ignore[arg-type]
    return {"goal_uuid": goal.goal_uuid, "title": goal.title, "status": launch._value(goal.status)}
