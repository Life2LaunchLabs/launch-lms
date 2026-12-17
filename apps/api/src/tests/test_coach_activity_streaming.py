"""Coach activities stream, and scripted lines arrive the same way (DEV-380, CO-12 follow-up). Tests are named after
the rules they prove.

R1 In coach activity threads (plan steps, the welcome and goal setup), Coach's generated lines appear as written.
R2 Scripted lines appear the same way (the web paces both; see the web thread pace tests).
R3 Until Coach's first words of a turn arrive, the thread shows Coach is working.
R4 If streaming fails, the turn still arrives whole; what the learner ends up with is the same as today's.
R5 (safety) A learner can't stream a turn into another learner's activity or goal setup.
"""

import asyncio
import json

import httpx
import pytest

from src.services.coach import activity_runs, activity_turns, reply_stream
from src.services.coach.activity_turns import Turn
from src.services.hub_advisor import OpenAIResponsesProvider
from src.tests.test_coach_activity_script import _session
from src.tests.test_coach_activity_thread import _do, _get, _plan, _to_card, routes
from src.tests.test_coach_streaming import _openai_events, _openai_whole, _pieces, _shown, _transport
from src.tests.test_goals import ADMIN, LEARNER, OTHER, _user

TURN_JSON = json.dumps({"reply": "Got it. \"Music\" is a big one\nfor lots of people.", "face": "cheer", "fill": ["Music"], "comment": None,
                        "show": None, "moves_on": False, "side": False, "look": None})
REPLY = "Got it. \"Music\" is a big one\nfor lots of people."


@pytest.fixture(autouse=True)
def _no_rate_limit(monkeypatch):
    monkeypatch.setattr(activity_runs, "_rate_limited", lambda user_id: False)


def _model(monkeypatch, events, seen):
    provider = OpenAIResponsesProvider("sk-test", "gpt-test", client=httpx.AsyncClient(transport=_transport(events, _openai_whole(TURN_JSON), seen)))
    monkeypatch.setattr(activity_turns, "_fixture", lambda: False)
    monkeypatch.setattr(activity_turns, "_provider", lambda db: provider)


async def _turn(sink):
    token = reply_stream.attach(sink.append) if sink is not None else None
    try:
        return await activity_turns.coach_turn(None, 1, {"learner_message": "music mostly"})
    finally:
        if token is not None:
            reply_stream._sink.reset(token)


async def _events(response) -> list[dict]:
    return [json.loads(line) for chunk in [part async for part in response.body_iterator] for line in chunk.splitlines() if line.strip()]


# R1 ------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("size", [1, 3, 8, 50])
def test_dev380_r1_only_the_reply_field_of_coachs_json_shows_as_it_is_written(size):
    words, events, raw = reply_stream.ReplyField(), [], ""
    for piece in _pieces(TURN_JSON, size):
        raw += piece
        events += words.feed(raw)
        shown = _shown(events)
        assert REPLY.startswith(shown), shown  # never a key, a brace or a half escape
    assert _shown(events) == REPLY
    assert [event["face"] for event in events if event["type"] == "face"] == ["cheer"]


def test_dev380_r1_a_generated_activity_line_streams_in_a_line_of_its_own_and_parses_the_same(monkeypatch):
    seen: list = []
    _model(monkeypatch, _openai_events(TURN_JSON), seen)
    sink: list[dict] = []
    streamed = asyncio.run(_turn(sink))
    plain = asyncio.run(_turn(None))
    assert seen == [True, False]
    assert sink[0] == {"type": "line"}
    assert len([event for event in sink if event["type"] in {"text", "delta"}]) > 5
    assert _shown(sink) == REPLY == streamed.reply
    assert streamed == plain and streamed.fill == ["Music"]


async def test_dev380_r1_the_activity_route_streams_coachs_words_and_ends_with_the_thread_view(monkeypatch):
    async def coach(db, user_id, context):
        reply_stream.new_line()
        reply_stream.emit({"type": "text", "text": "Got it."})
        return Turn("Got it.", fill=["Music"])
    monkeypatch.setattr(activity_turns, "coach_turn", coach)
    with _session() as db:
        plan = _plan(db)
        await _to_card(db, plan)
        response = await routes.stream_coach_activity_thread(*plan, activity_runs.ThreadAction(action="say", text="music mostly"), _user(LEARNER), db)
        assert response.media_type == "application/x-ndjson" and response.headers["x-accel-buffering"] == "no"
        events = await _events(response)
        assert [event["type"] for event in events] == ["line", "text", "final"]
        view = events[-1]["reply"]
        assert view == json.loads(json.dumps(_get(db, LEARNER, plan), default=str))
        assert [item["text"] for item in view["state"]["thread"] if item["kind"] == "coach"][-1] == "Got it."


async def test_dev380_r1_the_welcome_and_goal_setup_have_streaming_routes_too():
    from src.routers import goal_launch, onboarding

    paths = {route.path for route in [*goal_launch.router.routes, *onboarding.router.routes]}
    assert {"/{goal_uuid}/setup/stream", "/welcome/stream"} <= paths
    with open("../../docker/nginx.conf") as conf:
        unbuffered = conf.read()
    for path in ("coach/plans/[^/]+/steps/[^/]+/thread", "goals/[^/]+/setup", "onboarding/welcome"):
        assert path in unbuffered


# R3 ------------------------------------------------------------------------------------------------------------


def test_dev380_r3_coach_is_shown_working_before_the_first_words(monkeypatch):
    _model(monkeypatch, _openai_events(TURN_JSON), [])
    sink: list[dict] = []
    asyncio.run(_turn(sink))
    first_words = next(index for index, event in enumerate(sink) if event["type"] in {"text", "delta"})
    assert {"type": "status", "text": "Thinking…"} in sink[:first_words]


# R4 ------------------------------------------------------------------------------------------------------------


def test_dev380_r4_a_broken_activity_stream_still_gives_the_same_turn(monkeypatch):
    seen: list = []
    _model(monkeypatch, _openai_events(TURN_JSON, final=False), seen)
    sink: list[dict] = []
    turn = asyncio.run(_turn(sink))
    assert seen == [True, False]
    assert turn.reply == REPLY and turn.fill == ["Music"] and turn.face == "cheer"


async def test_dev380_r4_an_unstreamed_turn_leaves_the_same_thread_as_the_plain_route(monkeypatch):
    async def coach(db, user_id, context):
        return Turn("Okay.")
    monkeypatch.setattr(activity_turns, "coach_turn", coach)
    with _session() as db:
        first = _plan(db)
        await _to_card(db, first)
        await _do(db, LEARNER, first, "answer", beat_id="think", value=["Music"])
        response = await routes.stream_coach_activity_thread(*first, activity_runs.ThreadAction(action="done", beat_id="think"), _user(LEARNER), db)
        streamed = (await _events(response))[-1]["reply"]
        assert streamed["state"]["thread"] == _get(db, LEARNER, first)["state"]["thread"]


# R5 ------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("user", [OTHER, ADMIN])
async def test_dev380_r5_another_person_cant_stream_a_turn_into_my_activity(user, monkeypatch):
    said: list = []

    async def coach(db, user_id, context):
        said.append(user_id)
        return Turn("Okay.")
    monkeypatch.setattr(activity_turns, "coach_turn", coach)
    with _session() as db:
        plan = _plan(db)
        await _to_card(db, plan)
        before = _get(db, LEARNER, plan)["state"]["thread"]
        response = await routes.stream_coach_activity_thread(*plan, activity_runs.ThreadAction(action="say", text="Music"), _user(user), db)
        events = await _events(response)
        assert events[-1]["type"] == "error" and events[-1]["status"] in (403, 404)
        assert not [event for event in events if event["type"] in {"text", "delta", "final"}]
        assert said == [] and _get(db, LEARNER, plan)["state"]["thread"] == before


async def test_dev380_r5_another_learner_cant_stream_a_turn_into_my_goal_setup():
    from src.routers import goal_launch
    from src.services.coach import goal_setup
    from src.tests import test_goal_setup_coach as setup
    from src.tests.test_goals import _session as goals_session

    with goals_session() as db:
        goal_uuid = setup._draft(db)
        mine = await goal_setup.act(db, _user(LEARNER), goal_uuid, goal_setup.SetupAction(action="start"))
        response = await goal_launch.api_goal_setup_act_stream(goal_uuid, goal_setup.SetupAction(action="say", text="Mine now"), db, _user(OTHER))
        events = await _events(response)
        assert [event["type"] for event in events] == ["error"] and events[0]["status"] == 404
        assert goal_setup.view(db, _user(LEARNER), goal_uuid)["state"]["thread"] == mine["state"]["thread"]
