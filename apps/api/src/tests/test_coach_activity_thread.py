"""CO-8 (DEV-308) and CH-89 of CO-7 (DEV-307): a learner plays a coach activity as one thread, and keeps its result.

Tests are named after the rules they prove. Playing is the learner's own (only the person the plan is for can say
anything in the thread or change an answer), so the safety tests try it as the wrong person: another learner, staff
and an admin of another organization. Coach's own words come from a stub, so the tests prove what the server does
with them: a fill must fit the card, and it only ever goes on the card for the learner to confirm.
"""

import pytest
from fastapi import HTTPException
from sqlmodel import select

from src.db.goals import GoalStep, GoalTemplate, StepProgress
from src.db.learning import LearningRun, LearningRunStatus
from src.routers import coach_activities as routes
from src.services.coach import activity_runs, activity_turns
from src.services.coach.activity_runs import ThreadAction
from src.services.coach.activity_turns import Turn
from src.services.goals import templates
from src.tests.test_coach_activity_script import BUILDER, OUTSIDER, _coach_step, _save, _session
from src.tests.test_goals import ADMIN, LEARNER, OTHER, _issue, _user

PICTURE = {"kind": "picture", "url": "https://example.com/inner-world.png", "alt": "Bubbles"}
SCRIPT = {
    "coach": {"brief": "SECRET BRIEF for Coach only", "side_questions": "brief_return"},
    "result": {"title": "My inner world", "sections": [
        {"id": "section_1", "label": "On my mind", "answer": "think", "look": "chips"},
        {"id": "section_2", "label": "Life after school", "answer": "feel", "look": "gauge", "quote": "feel:comment"},
        {"id": "section_3", "label": "Who I want to be", "answer": "words", "look": "words"},
    ]},
    "beats": [
        {"id": "start", "kind": "moment", "moment": "start", "heading": "My inner world", "button": "Let's go"},
        {"id": "idea", "kind": "teach", "lines": ["Quick idea first."], "media": PICTURE, "lines_after": ["Nobody sees it but you."],
         "background": "SECRET BACKGROUND", "quick_replies": [{"label": "Makes sense", "moves_on": True}, {"label": "Give me an example"}]},
        {"id": "think", "kind": "ask", "lines": ["What do you think about most?"], "lines_after": ["Next one's quick, I promise."],
         "card": {"type": "pick_some", "choices": ["Friends", "Music", "The future"], "max_picks": 2}},
        {"id": "feel", "kind": "ask", "lines": ["How does life after school feel?"],
         "card": {"type": "scale", "scale": {"steps": 5, "low": "Scary", "high": "Exciting"}, "comment": "Why it feels that way"}},
        {"id": "words", "kind": "ask", "lines": ["Which matters more to you right now? And why?"], "card": {"type": "own_words"}},
        {"id": "end", "kind": "moment", "moment": "end", "heading": "Nice work", "button": "Done"},
    ],
}


@pytest.fixture(autouse=True)
def _no_rate_limit(monkeypatch):
    monkeypatch.setattr(activity_runs, "_rate_limited", lambda user_id: False)


def _coach(monkeypatch, *replies: Turn):
    """Coach answers the learner's messages with these turns, in order, reacts to answers with "Okay.", and records
    what it was shown."""
    seen, queue = [], list(replies)

    async def turn(db, user_id, context):
        seen.append(context)
        return queue.pop(0) if queue and not context.get("event") else Turn("Okay.")
    monkeypatch.setattr(activity_turns, "coach_turn", turn)
    return seen


def _plan(db, script=SCRIPT):
    uuid = _coach_step(db)
    _save(db, BUILDER, uuid, script)
    template = db.exec(select(GoalTemplate)).one()
    templates.publish(db, _user(ADMIN), 1, template.template_uuid, "First")
    goal = _issue(db, templates.template_or_404(db, 1, template.template_uuid))
    step = db.exec(select(GoalStep).where(GoalStep.goal_id == goal.id)).one()
    return goal.goal_uuid, step.step_uuid


async def _do(db, user, plan, action, **body):
    return await routes.act_in_coach_activity_thread(*plan, ThreadAction(action=action, **body), _user(user), db)


def _get(db, user, plan):
    return routes.get_coach_activity_thread(*plan, _user(user), db)


async def _status(call) -> int:
    with pytest.raises(HTTPException) as error:
        await call
    return error.value.status_code


def _kinds(view):
    return [(item["kind"], item.get("beat_id") or item.get("text"), item.get("mark")) for item in view["state"]["thread"]]


async def _to_card(db, plan):
    await _do(db, LEARNER, plan, "start")
    await _do(db, LEARNER, plan, "next")  # the start moment's button
    return await _do(db, LEARNER, plan, "next", text="Makes sense")  # a quick reply that moves on


async def test_ch73_teach_and_ask_beats_drop_into_one_thread_the_learner_can_scroll_back_through():
    with _session() as db:
        plan = _plan(db)
        view = await _to_card(db, plan)
        assert _kinds(view) == [
            ("coach", "Quick idea first.", None), ("media", "idea", None), ("coach", "Nobody sees it but you.", None),
            ("learner", "Makes sense", None), ("coach", "What do you think about most?", None), ("card", "think", None),
        ]
        # Coming back later shows the same thread.
        assert _get(db, LEARNER, plan)["state"]["thread"] == view["state"]["thread"]


async def test_ch74_the_progress_bar_counts_only_the_card_beats():
    with _session() as db:
        plan = _plan(db)
        view = await _to_card(db, plan)
        assert view["state"]["progress"] == 0
        await _do(db, LEARNER, plan, "answer", beat_id="think", value=["Music"])
        view = await _do(db, LEARNER, plan, "done", beat_id="think")
        assert view["state"]["progress"] == pytest.approx(1 / 3)


async def test_ch79_answering_does_not_move_on_only_the_cards_own_done_does(monkeypatch):
    _coach(monkeypatch)
    with _session() as db:
        plan = _plan(db)
        await _to_card(db, plan)
        view = await _do(db, LEARNER, plan, "answer", beat_id="think", value=["Music", "Friends"])
        assert view["state"]["at"] == 2 and view["state"]["answers"]["think"] == ["Music", "Friends"]
        assert await _status(_do(db, LEARNER, plan, "next")) == 422  # a card waits for its own Done
        assert await _status(_do(db, LEARNER, plan, "answer", beat_id="think", value=["Music", "Friends", "The future"])) == 422
        view = await _do(db, LEARNER, plan, "done", beat_id="think")
        assert view["state"]["at"] == 3 and ("coach", "Next one's quick, I promise.", None) in _kinds(view)
        # A scale is rated, then its comment added, before Done.
        await _do(db, LEARNER, plan, "answer", beat_id="feel", value=4)
        view = await _do(db, LEARNER, plan, "answer", beat_id="feel", comment="kinda nervous about money")
        assert view["state"]["at"] == 3 and view["state"]["answers"]["feel:comment"] == "kinda nervous about money"


async def test_ch80_an_own_words_card_keeps_their_exact_words_and_asks_once_more_when_the_answer_isnt_there(monkeypatch):
    seen = _coach(monkeypatch, Turn("What matters more to you?", "curious"), Turn("That's a big one.", "cheer", fill="Friends, I guess"))
    with _session() as db:
        plan = _plan(db)
        await _to_card(db, plan)
        for beat, value in (("think", ["Music"]), ("feel", 3)):
            await _do(db, LEARNER, plan, "answer", beat_id=beat, value=value)
            await _do(db, LEARNER, plan, "done", beat_id=beat)
        view = await _do(db, LEARNER, plan, "say", text="hmm not sure")
        assert "words" not in view["state"]["answers"] and _kinds(view)[-1] == ("coach", "What matters more to you?", None)
        view = await _do(db, LEARNER, plan, "say", text="friends i guess. i want to be someone they can count on")
        assert view["state"]["answers"]["words"] == "friends i guess. i want to be someone they can count on"
        assert _kinds(view)[-2:] == [("coach", "That's a big one.", None), ("card", "words", "filled")]
        assert view["state"]["at"] == 4  # the learner confirms with Done
        assert seen[-1]["beat"]["card"]["type"] == "own_words"


async def test_ch80_the_card_keeps_a_short_version_when_the_builder_chose_it(monkeypatch):
    _coach(monkeypatch, Turn("Here's the short of it.", fill="Being someone friends count on"))
    script = {**SCRIPT, "beats": [SCRIPT["beats"][4] | {"card": {"type": "own_words", "keeps": "short"}}]}
    with _session() as db:
        plan = _plan(db, script)
        await _do(db, LEARNER, plan, "start")
        view = await _do(db, LEARNER, plan, "say", text="friends i guess. like i want to be someone my friends can count on")
        assert view["state"]["answers"]["words"] == "Being someone friends count on"


async def test_ch81_a_chat_answer_shows_the_card_again_filled_in_for_the_learner_to_confirm(monkeypatch):
    _coach(monkeypatch, Turn("Got it.", fill=["Music", "Skating"]), Turn("Got it.", fill=["Music"]),
           Turn("That makes sense. I added it to your card.", fill=4, comment="kinda nervous about money"))
    with _session() as db:
        plan = _plan(db)
        await _to_card(db, plan)
        # A pick it can't fit (Skating isn't a choice and learners can't add their own) stays off the card; the
        # choice it can fit goes on.
        view = await _do(db, LEARNER, plan, "say", text="music and skating")
        assert view["state"]["answers"]["think"] == ["Music"] and _kinds(view)[-1] == ("card", "think", "filled")
        view = await _do(db, LEARNER, plan, "say", text="music mostly")
        assert view["state"]["answers"]["think"] == ["Music"] and _kinds(view)[-1] == ("card", "think", "filled")
        assert view["state"]["at"] == 2
        await _do(db, LEARNER, plan, "done", beat_id="think")
        view = await _do(db, LEARNER, plan, "say", text="4 but kinda nervous about money tbh")
        assert view["state"]["answers"]["feel"] == 4 and view["state"]["answers"]["feel:comment"] == "kinda nervous about money"


async def test_ch81_coach_adds_an_option_the_learner_named_only_when_the_builder_lets_learners_add_their_own(monkeypatch):
    _coach(monkeypatch, Turn("Added it.", fill=["Skating"]))
    beats = [SCRIPT["beats"][2] | {"card": {**SCRIPT["beats"][2]["card"], "own_options": True}}]
    with _session() as db:
        plan = _plan(db, {**SCRIPT, "beats": beats})
        await _do(db, LEARNER, plan, "start")
        view = await _do(db, LEARNER, plan, "say", text="skating, mostly")
        assert view["state"]["answers"]["think"] == ["Skating"]


HANDS_ON = {"id": "hands", "kind": "ask", "lines": ["Which of these sound fun?"],
            "card": {"type": "pick_some", "choices": ["Cutting metal", "Reading blueprints", "Fixing machines"], "own_options": True}}


@pytest.mark.parametrize("fill", [
    "Cutting metal, welding pipes",  # one string instead of a list
    ["cutting metal", "welding pipes"],  # the choice in other capitals
    {"picks": ["Cutting metal", "Welding pipes"]},  # wrapped in an object
])
async def test_ch81_a_pick_any_card_named_in_chat_comes_down_filled_with_the_choice_and_their_own_option(monkeypatch, fill):
    _coach(monkeypatch, Turn("Those sound like fun hands-on tasks. I put them on the card for you to check.", fill=fill))
    with _session() as db:
        plan = _plan(db, {**SCRIPT, "beats": [HANDS_ON]})
        await _do(db, LEARNER, plan, "start")
        view = await _do(db, LEARNER, plan, "say", text="Cutting metal sounds fun, and also welding pipes")
        assert view["state"]["answers"]["hands"] == ["Cutting metal", "Welding pipes"]
        assert _kinds(view)[-1] == ("card", "hands", "filled")


async def test_ch81_a_choice_the_learner_named_goes_on_the_card_even_when_coach_sends_no_fill(monkeypatch):
    _coach(monkeypatch, Turn("Those sound fun. I put them on the card for you to check."))
    with _session() as db:
        plan = _plan(db, {**SCRIPT, "beats": [HANDS_ON]})
        await _do(db, LEARNER, plan, "start")
        await _do(db, LEARNER, plan, "answer", beat_id="hands", value=["Fixing machines"])
        view = await _do(db, LEARNER, plan, "say", text="Cutting metal sounds fun")
        assert view["state"]["answers"]["hands"] == ["Fixing machines", "Cutting metal"]
        assert _kinds(view)[-1] == ("card", "hands", "filled")


async def test_ch81_coach_never_says_it_filled_the_card_when_nothing_went_on_it(monkeypatch):
    _coach(monkeypatch, Turn("Nice. I put them on the card for you to check.", fill=["Skating"]))
    with _session() as db:
        plan = _plan(db)
        await _to_card(db, plan)
        view = await _do(db, LEARNER, plan, "say", text="skating i guess")
        assert "think" not in view["state"]["answers"]
        assert _kinds(view)[-1] == ("coach", activity_runs.NOTHING_FILLED, None)


async def test_ch81_coach_never_fills_a_card_the_builder_said_it_cant(monkeypatch):
    _coach(monkeypatch, Turn("Okay.", fill=["Music"]))
    beats = [SCRIPT["beats"][2] | {"card": {**SCRIPT["beats"][2]["card"], "coach_can_fill": False}}]
    with _session() as db:
        plan = _plan(db, {**SCRIPT, "beats": beats})
        await _do(db, LEARNER, plan, "start")
        view = await _do(db, LEARNER, plan, "say", text="music")
        assert "think" not in view["state"]["answers"]


async def test_ch82_ch92_a_card_asked_for_again_comes_down_to_the_end_of_the_thread(monkeypatch):
    _coach(monkeypatch, Turn("Sure, here it is.", show="idea"), Turn("Sure.", show="words"))
    with _session() as db:
        plan = _plan(db)
        await _to_card(db, plan)
        view = await _do(db, LEARNER, plan, "say", text="wait can i see that inner world picture again?")
        assert _kinds(view)[-2:] == [("coach", "Sure, here it is.", None), ("media", "idea", None)]
        # A card that hasn't come into the chat yet can't be shown.
        view = await _do(db, LEARNER, plan, "say", text="show me the last one")
        assert _kinds(view)[-1] == ("coach", "Sure.", None)
        assert await _status(_do(db, LEARNER, plan, "show", beat_id="words")) == 422
        view = await _do(db, LEARNER, plan, "show", beat_id="think")
        assert _kinds(view)[-1] == ("card", "think", None)


async def test_ch91_changing_an_answer_brings_the_card_down_marked_updated_so_coach_can_react(monkeypatch):
    seen = _coach(monkeypatch)
    with _session() as db:
        plan = _plan(db)
        await _to_card(db, plan)
        await _do(db, LEARNER, plan, "answer", beat_id="think", value=["Music"])
        await _do(db, LEARNER, plan, "done", beat_id="think")
        await _do(db, LEARNER, plan, "answer", beat_id="think", value=["Friends"])
        view = await _do(db, LEARNER, plan, "done", beat_id="think")
        assert view["state"]["answers"]["think"] == ["Friends"] and view["state"]["at"] == 3
        assert _kinds(view)[-2:] == [("card", "think", "updated"), ("coach", "Okay.", None)]
        assert seen[-1]["event"] == "changed" and seen[-1]["answer_on_card"] == ["Friends"]


async def test_ch89_finishing_keeps_the_result_on_the_plan_finishes_the_step_and_doing_it_again_keeps_it_until_the_new_one_is_done(monkeypatch):
    _coach(monkeypatch)
    with _session() as db:
        plan = _plan(db)
        await _to_card(db, plan)
        for beat, value in (("think", ["Music"]), ("feel", 4), ("words", "Friends")):
            await _do(db, LEARNER, plan, "answer", beat_id=beat, value=value)
            await _do(db, LEARNER, plan, "done", beat_id=beat)
        view = await _do(db, LEARNER, plan, "next")  # the end moment's Done
        assert view["state"]["finished"] and view["result"]["answers"]["words"] == "Friends"
        assert view["result"]["result"]["title"] == "My inner world"
        run = db.exec(select(LearningRun)).one()
        assert run.status == LearningRunStatus.COMPLETED
        assert db.exec(select(StepProgress)).one().status == "completed"
        view = await _do(db, LEARNER, plan, "again")
        assert view["state"]["at"] == 0 and view["result"]["answers"]["words"] == "Friends"
        assert db.exec(select(StepProgress)).one().status == "completed"


async def test_ch89_staff_who_work_with_the_learner_see_the_thread_but_only_the_learner_can_play_it(monkeypatch):
    _coach(monkeypatch)
    with _session() as db:
        plan = _plan(db)
        await _to_card(db, plan)
        staff_view = _get(db, ADMIN, plan)
        assert staff_view["state"]["thread"] and staff_view["can_play"] is False
        assert _get(db, LEARNER, plan)["can_play"] is True
        for user in (ADMIN, BUILDER):
            assert await _status(_do(db, user, plan, "answer", beat_id="think", value=["Music"])) in (403, 404)
            assert await _status(_do(db, user, plan, "say", text="pick music")) in (403, 404)


@pytest.mark.parametrize("user", [OTHER, OUTSIDER])
async def test_ch89_another_learner_or_another_organization_can_neither_see_nor_play_the_thread(user, monkeypatch):
    _coach(monkeypatch)
    with _session() as db:
        plan = _plan(db)
        await _to_card(db, plan)
        with pytest.raises(HTTPException) as error:
            _get(db, user, plan)
        assert error.value.status_code in (403, 404)
        assert await _status(_do(db, user, plan, "done", beat_id="think")) in (403, 404)


async def test_ch84_learners_never_get_the_coach_brief_or_a_beats_background(monkeypatch):
    seen = _coach(monkeypatch, Turn("An example: daydreams count."))
    with _session() as db:
        plan = _plan(db)
        await _do(db, LEARNER, plan, "start")
        view = await _do(db, LEARNER, plan, "next")
        assert "SECRET" not in str(view)
        from src.services.goals.activity_view import step_activity
        assert "SECRET" not in str(step_activity(db, _user(LEARNER), *plan))
        await _do(db, LEARNER, plan, "say", text="Give me an example")
        assert seen[-1]["brief"] == "SECRET BRIEF for Coach only" and seen[-1]["beat"]["background"] == "SECRET BACKGROUND"


async def test_without_coach_an_own_words_answer_still_goes_on_the_card_and_anything_else_says_coach_lost_its_thought(monkeypatch):
    async def down(db, user_id, context):
        raise activity_turns.AdvisorUnavailable("off")
    monkeypatch.setattr(activity_turns, "coach_turn", down)
    with _session() as db:
        plan = _plan(db)
        await _to_card(db, plan)
        view = await _do(db, LEARNER, plan, "say", text="music")
        assert view["state"]["thread"][-1]["face"] == "oops" and view["state"]["thread"][-1]["failed"] == "music"  # CH-17
        for beat, value in (("think", ["Music"]), ("feel", 4)):
            await _do(db, LEARNER, plan, "answer", beat_id=beat, value=value)
            await _do(db, LEARNER, plan, "done", beat_id=beat)
        view = await _do(db, LEARNER, plan, "say", text="my friends")
        assert view["state"]["answers"]["words"] == "my friends" and _kinds(view)[-1] == ("card", "words", "filled")
