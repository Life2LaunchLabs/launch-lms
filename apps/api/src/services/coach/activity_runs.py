"""A learner playing a coach activity step (CO-8), and its result kept on the plan (CH-89).

Anyone who can view the goal can read the thread and the result, so staff who work with the learner see it; only the
learner the goal is for can play it, the same as any activity step. The run's data keeps the thread under ``coach``
and, once finished, the result under ``coach_result``. Doing it again starts a fresh thread and keeps the old result
until the new one is finished.
"""

from __future__ import annotations

import re
from datetime import datetime
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm.attributes import flag_modified
from sqlmodel import Session, select

from src.db.learning import LearningActivity, LearningRun, LearningRunStatus
from src.db.users import PublicUser, User
from src.services.coach import activity_made
from src.services.coach import activity_side as side
from src.services.coach import activity_thread as thread
from src.services.coach import activity_turns as turns
from src.services.coach.activity_fill import pick_fill
from src.services.coach.activity_script import script_of
from src.services.goals import access
from src.services.goals.goals import step_or_404
from src.services.hub_advisor import AdvisorUnavailable, relevant_advisor_resources

RATE_LIMIT, RATE_WINDOW = 20, 60

Action = Literal["start", "again", "next", "answer", "done", "show", "say", "retry", "skip", "back"]


class ThreadAction(BaseModel):
    action: Action
    beat_id: str | None = Field(default=None, max_length=64)
    value: object = None
    comment: str | None = Field(default=None, max_length=300)
    text: str | None = Field(default=None, max_length=1000)


def _activity(db: Session, current_user: PublicUser, goal_uuid: str, step_uuid: str):
    goal = access.goal_or_404(db, goal_uuid)
    access.require(db, goal, current_user.id, "view_plan")
    step = step_or_404(db, goal, step_uuid)
    activity = db.get(LearningActivity, step.activity_id) if step.type == "activity" and step.activity_id else None
    script = script_of(activity.settings) if activity else None
    if script is None:
        raise HTTPException(status_code=422, detail="This step is not a coach activity")
    return goal, step, activity, script


def _view(goal, step, activity, script: dict, run: LearningRun | None, user_id: int, name: str = "") -> dict:
    data = (run.data if run else None) or {}
    state = data.get(thread.STATE_KEY)
    can_play = goal.subject_user_id == user_id
    return {
        "goal": {"goal_uuid": goal.goal_uuid, "title": goal.title},
        "step": {"step_uuid": step.step_uuid, "title": step.title},
        "activity": {"activity_uuid": activity.activity_uuid, "title": activity.title},
        "script": thread.learner_script(script),
        "state": {**state, "progress": thread.progress(script, state)} if state else None,
        "result": data.get(thread.RESULT_KEY),
        "can_play": can_play,
        "learner_name": name,
        # Staff see the learner's answers, side questions and what it made (CH-19).
        "answers": None if can_play else activity_made.answers_view(script, state, data.get(thread.RESULT_KEY)),
    }


def view(db: Session, current_user: PublicUser, goal_uuid: str, step_uuid: str) -> dict:
    """The thread and the result, for the learner or staff who can view the goal."""
    goal, step, activity, script = _activity(db, current_user, goal_uuid, step_uuid)
    run = db.exec(select(LearningRun).where(LearningRun.goal_step_id == step.id, LearningRun.user_id == goal.subject_user_id)).first() if goal.subject_user_id else None
    return _view(goal, step, activity, script, run, current_user.id, _first_name(db, goal.subject_user_id) if goal.subject_user_id else "")


def _rate_limited(user_id: int) -> bool:
    from src.services.security.rate_limiting import check_rate_limit

    allowed, _, _ = check_rate_limit(f"coach_activity:{user_id}", RATE_LIMIT, RATE_WINDOW)
    return not allowed


def _finish(db: Session, learner: PublicUser, run: LearningRun, step, activity, script: dict, state: dict) -> None:
    """Keep the result on the plan, put what it made where it goes (CH-16) and finish the step (CH-89)."""
    now = datetime.utcnow()
    answers = state.get("answers", {})
    went = activity_made.keep(db, learner, step, activity, script, answers)
    run.data = {**(run.data or {}), thread.RESULT_KEY: {
        "made_on": now.isoformat(), "answers": answers, "result": script.get("result") or {"title": "", "sections": []}, "went": went,
    }}
    run.status, run.completed_at = LearningRunStatus.COMPLETED, now


def _first_name(db: Session, user_id: int) -> str:
    user = db.get(User, user_id)
    return (user.first_name or "").strip() if user else ""


NOTHING_FILLED = "I couldn't put that on the card. Tap your answer on the card, then Done."
_CARD_CLAIM = re.compile(r"\b(put|added|add|filled|fill|marked|picked|checked)\b[^.!?]*\bcard\b", re.IGNORECASE)


def _claims_card(reply: str) -> bool:
    return bool(_CARD_CLAIM.search(reply or ""))


async def _say(db: Session, user_id: int, script: dict, state: dict, text: str, again: bool = False) -> dict:
    """The learner types in the chat: Coach answers, and may fill the live card, show a card again or move on."""
    beat = thread.current(script, state)
    if beat is None:
        raise HTTPException(status_code=422, detail="This activity is finished")
    if _rate_limited(user_id):
        raise HTTPException(status_code=429, detail="Too many messages. Try again shortly.")
    if not again:  # Try again sends the same words once more without a second copy in the thread (CH-17).
        thread.push(state, kind="learner", text=text)
    card = beat.get("card") if beat["kind"] == "ask" else None
    own_words = bool(card) and card["type"] == "own_words"
    try:
        turn = await turns.coach_turn(db, user_id, turns.context_for(script, state, _first_name(db, user_id), message=text))
    except AdvisorUnavailable:
        if not own_words:
            return side.lost(state, text)
        turn = turns.Turn("Here's what I'll keep. Change anything, then tap Done.", "talk", fill=text)
    fill = turn.fill
    if own_words:
        # Their exact words, unless the builder chose a short version (CH-80). Asked once more, it takes what they said.
        if fill in (None, "") and card.get("ask_again") and beat["id"] not in state.setdefault("asked_again", []):
            state["asked_again"].append(beat["id"])
        else:
            fill = (fill if card.get("keeps") == "short" and isinstance(fill, str) and fill.strip() else text)
    elif card and card["type"] in turns.FILLABLE and card.get("coach_can_fill"):
        fill = pick_fill(card, fill, text, state.get("answers", {}).get(beat["id"]))
    else:
        fill = None
    filled = False
    if fill not in (None, "", []) or (turn.comment and card and card["type"] == "scale"):
        try:
            thread.answer(script, state, beat["id"], fill if fill not in (None, "", []) else None, turn.comment if card["type"] == "scale" and (card.get("comment") or "").strip() else None)
            filled = True
        except HTTPException:
            filled = False
    reply = turn.reply
    if card and card["type"] in turns.FILLABLE and not filled and _claims_card(reply):
        # Coach said it put something on the card but nothing fit: never tell the learner it's there when it isn't.
        reply = NOTHING_FILLED
    # A side question gets Tell me more and Back to the activity (CH-14).
    asked_aside = turn.side and not filled and not turn.show and not turn.moves_on
    thread.push(state, kind="coach", text=reply, face=turn.face, **({"more": True} if asked_aside else {}))
    if filled:
        thread.push(state, kind="card", beat_id=beat["id"], mark="filled")
    elif turn.show and thread.shown(state, turn.show):
        thread.show_again(script, state, turn.show)
    elif turn.moves_on and beat["kind"] == "teach" and beat.get("moves_on_when_lands"):
        thread.enter(script, state, state["at"] + 1)
    return state


async def _things_to_show(request, db: Session, current_user: PublicUser, org_id: int | None) -> list[dict]:
    """The organization's resources this learner can open, for Coach to pick one to look at (CH-13)."""
    if request is None or not org_id:
        return []
    from src.services.resources import list_resources

    try:
        return await list_resources(request, org_id, current_user, db)
    except HTTPException:
        return []


async def _react(db: Session, user_id: int, script: dict, state: dict, beat_id: str, event: str, resources: list[dict] | None = None) -> None:
    """Coach's short line about an answer, when the builder asked for one; nothing if no model can answer. After an
    answer it may show one thing to look at that fits it (CH-13)."""
    found = thread.beat_by_id(script, beat_id)
    if not found or not (found[1].get("card") or {}).get("reacts", True):
        return
    offered = []
    if event == "answered" and resources:
        query = " ".join([*(found[1].get("lines") or []), side.answer_text(found[1], state.get("answers", {}).get(beat_id))])
        offered = relevant_advisor_resources(query, resources)[: side.MAX_LOOKS]
    try:
        turn = await turns.coach_turn(db, user_id, turns.context_for(script, state, _first_name(db, user_id), event=event, beat_id=beat_id, things_to_show=offered))
    except AdvisorUnavailable:
        return
    thread.push(state, kind="coach", text=turn.reply, face=turn.face)
    side.show_look(state, beat_id, turn.look, offered)


async def act(db: Session, current_user: PublicUser, goal_uuid: str, step_uuid: str, body: ThreadAction, request=None) -> dict:
    """One thing the learner does in the thread. Only the learner the goal is for, on a step that's open."""
    from src.services.goals import goals as goal_service

    goal, step, activity, script = _activity(db, current_user, goal_uuid, step_uuid)
    goal_service.start_activity(db, current_user, goal_uuid, step_uuid)
    run = db.exec(select(LearningRun).where(LearningRun.goal_step_id == step.id, LearningRun.user_id == current_user.id)).one()
    state = (run.data or {}).get(thread.STATE_KEY)
    if state is None or (body.action == "again" and state.get("finished")):
        state = thread.fresh(script)
    elif body.action == "next":
        state = thread.next_beat(script, state, body.text)
    elif body.action == "answer":
        state = thread.answer(script, state, body.beat_id or "", body.value, body.comment)
    elif body.action == "done":
        live = (thread.current(script, state) or {}).get("id") == body.beat_id
        if live:
            resources = await _things_to_show(request, db, current_user, goal.org_id)
            await _react(db, current_user.id, script, state, body.beat_id or "", "answered", resources)
        state, changed = thread.done(script, state, body.beat_id or "")
        if changed:
            await _react(db, current_user.id, script, state, body.beat_id or "", "changed")
    elif body.action == "show":
        state = thread.show_again(script, state, body.beat_id or "")
    elif body.action == "retry":
        said = side.take_failure(state)
        state = await _say(db, current_user.id, script, state, said, again=True)
    elif body.action == "skip":
        state = side.skip(script, state)
    elif body.action == "back":
        state = side.back(script, state)
    elif body.action == "say":
        if not (body.text or "").strip():
            raise HTTPException(status_code=422, detail="Write a message")
        state = await _say(db, current_user.id, script, state, body.text.strip())
    if state.get("finished") and not state.get("kept"):
        _finish(db, current_user, run, step, activity, script, state)
        state["kept"] = True
    run.data = {**(run.data or {}), thread.STATE_KEY: state}
    flag_modified(run, "data")
    run.update_date = str(datetime.utcnow())
    db.add(run)
    db.commit()
    db.refresh(run)
    from src.services.goals import completion

    completion.on_run_changed(db, run)
    db.commit()
    return _view(goal, step, activity, script, run, current_user.id, _first_name(db, goal.subject_user_id) if goal.subject_user_id else "")
