"""CO-1's rules inside the CO-8 thread (DEV-301): something to look at after an answer (CH-13), side questions
(CH-14), Coach unable to answer (CH-17) and tapping or typing into match and blank cards (CH-18)."""

from __future__ import annotations

import pytest

from src.services.coach import activity_runs, activity_side, activity_turns
from src.services.coach.activity_turns import Turn
from src.tests.test_coach_activity_thread import SCRIPT, _coach, _do, _kinds, _plan, _status, _to_card
from src.tests.test_coach_activity_script import _session
from src.tests.test_goals import LEARNER, OTHER

RESOURCES = [
    {"resource_uuid": "resource_music", "title": "A day as a music producer", "resource_type": "video", "description": "Music careers", "tags": [{"name": "music"}]},
    {"resource_uuid": "resource_cars", "title": "Fixing cars", "resource_type": "article", "description": "Mechanics", "tags": []},
]


@pytest.fixture(autouse=True)
def _no_rate_limit(monkeypatch):
    monkeypatch.setattr(activity_runs, "_rate_limited", lambda user_id: False)


@pytest.fixture
def resources(monkeypatch):
    async def found(request, db, current_user, org_id):
        return RESOURCES
    monkeypatch.setattr(activity_runs, "_things_to_show", found)


async def _answer(db, plan, beat_id="think", value=("Music",)):
    await _do(db, LEARNER, plan, "answer", beat_id=beat_id, value=list(value))
    return await _do(db, LEARNER, plan, "done", beat_id=beat_id)


async def test_ch13_after_an_answer_coach_may_show_one_thing_to_look_at_that_fits_it(monkeypatch, resources):
    seen = []

    async def turn(db, user_id, context):
        seen.append(context)
        return Turn("Music, nice. Ever thought about making it?", "cheer", look="resource_music")
    monkeypatch.setattr(activity_turns, "coach_turn", turn)
    with _session() as db:
        plan = _plan(db)
        await _to_card(db, plan)
        view = await _answer(db, plan)
        offered = seen[-1]["things_to_show"]
        assert offered[0]["id"] == "resource_music" and "resource_cars" not in {item["id"] for item in offered}
        looks = [item for item in view["state"]["thread"] if item["kind"] == "look"]
        assert len(looks) == 1 and looks[0]["resource"]["title"] == "A day as a music producer"


async def test_ch13_coach_can_only_show_something_it_was_offered(monkeypatch, resources):
    async def turn(db, user_id, context):
        return Turn("Nice.", look="resource_somewhere_else")
    monkeypatch.setattr(activity_turns, "coach_turn", turn)
    with _session() as db:
        plan = _plan(db)
        await _to_card(db, plan)
        view = await _answer(db, plan)
        assert not [item for item in view["state"]["thread"] if item["kind"] == "look"]


async def test_ch14_a_side_question_gets_a_short_answer_with_tell_me_more_and_back_to_the_activity(monkeypatch):
    _coach(monkeypatch, Turn("Usually yes, but you can start now.", "curious", side=True))
    with _session() as db:
        plan = _plan(db)
        await _to_card(db, plan)
        view = await _do(db, LEARNER, plan, "say", text="do you need college for that?")
        last = view["state"]["thread"][-1]
        assert last["kind"] == "coach" and last.get("more") is True
        # Back to the activity brings the card they were on back down; nothing was answered or skipped.
        view = await _do(db, LEARNER, plan, "back")
        assert _kinds(view)[-1] == ("card", "think", None) and view["state"]["at"] == 2 and "think" not in view["state"]["answers"]


async def test_ch17_when_coach_cant_answer_try_again_sends_the_same_words_and_answers_stay(monkeypatch):
    calls = []

    async def flaky(db, user_id, context):
        calls.append(context["learner_message"])
        if len(calls) == 1:
            raise activity_turns.AdvisorUnavailable("down")
        return Turn("Here's the thing.", side=True)
    monkeypatch.setattr(activity_turns, "coach_turn", flaky)
    with _session() as db:
        plan = _plan(db)
        await _to_card(db, plan)
        await _do(db, LEARNER, plan, "answer", beat_id="think", value=["Music"])
        view = await _do(db, LEARNER, plan, "say", text="why does this matter?")
        assert view["state"]["thread"][-1]["text"] == activity_side.LOST
        view = await _do(db, LEARNER, plan, "retry")
        assert calls == ["why does this matter?", "why does this matter?"]
        assert [item["text"] for item in view["state"]["thread"] if item["kind"] == "learner"].count("why does this matter?") == 1
        assert activity_side.LOST not in [item.get("text") for item in view["state"]["thread"]]
        assert view["state"]["answers"]["think"] == ["Music"]
        assert await _status(_do(db, LEARNER, plan, "retry")) == 409  # nothing left to try again


async def test_ch17_skip_this_part_moves_on_and_keeps_the_answers_already_given(monkeypatch):
    async def down(db, user_id, context):
        raise activity_turns.AdvisorUnavailable("down")
    monkeypatch.setattr(activity_turns, "coach_turn", down)
    with _session() as db:
        plan = _plan(db)
        await _to_card(db, plan)
        await _answer(db, plan)
        await _do(db, LEARNER, plan, "answer", beat_id="feel", value=3)
        await _do(db, LEARNER, plan, "say", text="hmm")
        view = await _do(db, LEARNER, plan, "skip")
        assert view["state"]["at"] == 4 and view["state"]["answers"]["think"] == ["Music"] and view["state"]["answers"]["feel"] == 3
        assert _kinds(view)[-1] == ("card", "words", None)


async def test_ch17_api_nobody_but_the_learner_can_try_again_or_skip(monkeypatch):
    async def down(db, user_id, context):
        raise activity_turns.AdvisorUnavailable("down")
    monkeypatch.setattr(activity_turns, "coach_turn", down)
    with _session() as db:
        plan = _plan(db)
        await _to_card(db, plan)
        await _do(db, LEARNER, plan, "say", text="hmm")
        for action in ("retry", "skip", "back"):
            assert await _status(_do(db, OTHER, plan, action)) in (403, 404)


BLANKS = {"id": "job", "kind": "ask", "lines": ["Finish the sentence."],
          "card": {"type": "blanks", "sentence": "A good summer job lets me ___ and ___.", "words": ["help people", "be outside", "earn a lot"]}}
MATCH = {"id": "pairs", "kind": "ask", "lines": ["Which job uses each thing?"],
         "card": {"type": "match", "pairs": [{"left": "Drawing", "right": "Sign painter"}, {"left": "Helping people", "right": "Camp counselor"}]}}


async def test_ch18_a_blank_takes_a_tapped_word_or_one_the_learner_types(monkeypatch):
    _coach(monkeypatch)
    with _session() as db:
        plan = _plan(db, {**SCRIPT, "beats": [BLANKS]})
        await _do(db, LEARNER, plan, "start")
        view = await _do(db, LEARNER, plan, "answer", beat_id="job", value={"1": "help people", "2": "work with animals"})
        assert view["state"]["answers"]["job"] == {"1": "help people", "2": "work with animals"}


async def test_ch18_a_pair_only_matches_the_cards_own_sides(monkeypatch):
    _coach(monkeypatch)
    with _session() as db:
        plan = _plan(db, {**SCRIPT, "beats": [MATCH]})
        await _do(db, LEARNER, plan, "start")
        view = await _do(db, LEARNER, plan, "answer", beat_id="pairs", value={"Drawing": "Sign painter", "Helping people": "Camp counselor"})
        assert view["state"]["answers"]["pairs"]["Drawing"] == "Sign painter"
        assert await _status(_do(db, LEARNER, plan, "answer", beat_id="pairs", value={"Drawing": "Astronaut"})) == 422
