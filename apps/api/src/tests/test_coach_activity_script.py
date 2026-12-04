"""CO-6 (DEV-306): building a coach activity as a script of beats.

Tests are named after the rules they prove. CH-70 is a safety rule (only staff who can build plans make a coach
activity), so its API tests try reading and saving a script as the wrong person: a learner, staff without the
permission, and an admin of another organization. The routes are called the way the web calls them.
"""

from copy import deepcopy

import pytest
from fastapi import HTTPException
from sqlmodel import select

from src.db.learning import LearningActivity
from src.db.organizations import Organization
from src.db.user_organizations import UserOrganization
from src.db.users import User
from src.routers import coach_activities as routes
from src.routers.coach_activities import ScriptSave
from src.services.coach.activity_script import CARD_TYPES, SCRIPT_KEY, answers, starter_script
from src.services.goals import templates
from src.tests.test_goals import ADMIN, LEARNER, NOW, OTHER, _document, _session as _goal_session, _user

BUILDER, OUTSIDER = 4, 5


def _session():
    db = _goal_session()
    # Finishing a coach activity writes to the learner's portfolio (CH-16).
    from sqlmodel import SQLModel

    from src.db import portfolio as portfolio_tables, portfolio_records as record_tables

    tables = [value.__table__ for module in (portfolio_tables, record_tables) for value in vars(module).values()
              if hasattr(value, "__table__") and getattr(value, "__module__", "") == module.__name__]
    SQLModel.metadata.create_all(db.get_bind(), tables=tables)
    db.add(Organization(id=2, org_uuid="org_2", name="Elsewhere", slug="elsewhere", email="e@example.com", creation_date=NOW, update_date=NOW))
    db.add_all([
        User(id=BUILDER, user_uuid="user_4", username="bea", email="b@example.com", first_name="Bea", last_name="Builder", creation_date=NOW, update_date=NOW),
        User(id=OUTSIDER, user_uuid="user_5", username="oz", email="o@example.com", first_name="Oz", last_name="Outside", creation_date=NOW, update_date=NOW),
        UserOrganization(user_id=BUILDER, org_id=1, role_id=2, permissions=["build_plans"], creation_date=NOW, update_date=NOW),
        UserOrganization(user_id=OUTSIDER, org_id=2, role_id=1, creation_date=NOW, update_date=NOW),
    ])
    # OTHER is staff with the default permissions, which don't include building plans.
    other = db.exec(select(UserOrganization).where(UserOrganization.user_id == OTHER)).one()
    other.role_id, other.permissions = 2, ["run_assignments", "review_work"]
    db.add(other)
    db.commit()
    return db


def _coach_step(db, title="My inner world") -> str:
    made = templates.create_template(db, _user(ADMIN), 1, _document({"type": "activity", "title": title, "config": {"coach": True}}))
    return made["document"]["stages"][0]["steps"][0]["config"]["activity_uuid"]


def _get(db, user, uuid, org_id=1):
    return routes.get_coach_activity_script(uuid, org_id, _user(user), db)


def _save(db, user, uuid, script, org_id=1, title=None):
    return routes.save_coach_activity_script(uuid, org_id, ScriptSave(script=script, title=title), _user(user), db)


def _status(call) -> int:
    with pytest.raises(HTTPException) as error:
        call()
    return error.value.status_code


def _ask(beat_id="ask_1", card=None, **extra):
    return {"id": beat_id, "kind": "ask", "title": "What they think about most", "lines": ["When no one's around, what do you think about most?"],
            "card": card or {"type": "pick_some", "choices": ["Friends", "Music", "The future"], "max_picks": 3}, **extra}


def test_ch70_a_new_coach_activity_step_gets_a_script_of_beats_ready_to_rewrite():
    with _session() as db:
        uuid = _coach_step(db)
        activity = db.exec(select(LearningActivity).where(LearningActivity.activity_uuid == uuid)).one()
        kinds = [beat["kind"] for beat in activity.settings[SCRIPT_KEY]["beats"]]
        assert kinds == ["moment", "teach", "ask", "moment"]
        assert _get(db, BUILDER, uuid)["script"]["beats"][0]["heading"] == "My inner world"


def test_ch70_staff_who_build_plans_add_reorder_copy_and_remove_beats_and_the_order_is_kept():
    with _session() as db:
        uuid = _coach_step(db)
        beats = _get(db, BUILDER, uuid)["script"]["beats"]
        start, teach, ask, end = beats
        copy = {**deepcopy(ask), "id": "beat_copy", "title": "Another question"}
        saved = _save(db, BUILDER, uuid, {"beats": [start, ask, copy, end]}, title="My inner world, v2")
        assert [beat["id"] for beat in saved["script"]["beats"]] == [start["id"], ask["id"], "beat_copy", end["id"]]
        assert teach["id"] not in {beat["id"] for beat in saved["script"]["beats"]}
        assert saved["title"] == "My inner world, v2"
        assert [beat["id"] for beat in _get(db, ADMIN, uuid)["script"]["beats"]] == [start["id"], ask["id"], "beat_copy", end["id"]]


def test_ch70_a_learner_cannot_read_or_save_a_coach_activity_script():
    with _session() as db:
        uuid = _coach_step(db)
        before = _get(db, ADMIN, uuid)["script"]
        assert _status(lambda: _get(db, LEARNER, uuid)) == 403
        assert _status(lambda: _save(db, LEARNER, uuid, {"beats": []})) == 403
        assert _get(db, ADMIN, uuid)["script"] == before


def test_ch70_staff_without_build_plans_cannot_read_or_save_a_coach_activity_script():
    with _session() as db:
        uuid = _coach_step(db)
        assert _status(lambda: _get(db, OTHER, uuid)) == 403
        assert _status(lambda: _save(db, OTHER, uuid, {"beats": []})) == 403


def test_ch70_an_admin_of_another_organization_cannot_find_or_save_the_script():
    with _session() as db:
        uuid = _coach_step(db)
        before = _get(db, ADMIN, uuid)["script"]
        # Asking under their own organization finds nothing; asking under ours isn't allowed.
        assert _status(lambda: _get(db, OUTSIDER, uuid, org_id=2)) == 404
        assert _status(lambda: _save(db, OUTSIDER, uuid, {"beats": []}, org_id=2)) == 404
        assert _status(lambda: _save(db, OUTSIDER, uuid, {"beats": []}, org_id=1)) == 403
        assert _get(db, ADMIN, uuid)["script"] == before


def test_ch70_a_published_copy_of_the_script_is_locked_and_only_the_draft_is_edited():
    with _session() as db:
        uuid = _coach_step(db)
        template = db.exec(select(LearningActivity).where(LearningActivity.activity_uuid == uuid)).one().goal_template_id
        templates.publish(db, _user(ADMIN), 1, _uuid_of(db, template), "First")
        frozen = db.exec(select(LearningActivity).where(LearningActivity.frozen_from_id.is_not(None))).first()  # type: ignore[union-attr]
        assert frozen is not None and frozen.settings[SCRIPT_KEY]
        assert _status(lambda: _get(db, ADMIN, frozen.activity_uuid)) == 404
        assert _status(lambda: _save(db, ADMIN, frozen.activity_uuid, frozen.settings[SCRIPT_KEY])) == 404


def _uuid_of(db, template_id):
    from src.db.goals import GoalTemplate

    return db.get(GoalTemplate, template_id).template_uuid


def test_ch70_an_ordinary_activity_is_not_a_coach_activity():
    with _session() as db:
        made = templates.create_template(db, _user(ADMIN), 1, _document({"type": "activity", "title": "Quiz", "config": {}}))
        uuid = made["document"]["stages"][0]["steps"][0]["config"]["activity_uuid"]
        assert _status(lambda: _get(db, ADMIN, uuid)) == 404


def test_ch71_there_are_three_beat_kinds_and_pictures_and_videos_belong_only_to_teach_beats():
    with _session() as db:
        uuid = _coach_step(db)
        picture = {"kind": "picture", "url": "https://example.com/inner.png"}
        teach = {"id": "teach_1", "kind": "teach", "title": "What an inner world is", "lines": ["Quick idea first."], "media": picture}
        assert _save(db, BUILDER, uuid, {"beats": [teach]})["script"]["beats"][0]["media"]["kind"] == "picture"
        assert _status(lambda: _save(db, BUILDER, uuid, {"beats": [_ask(media=picture)]})) == 422
        assert _status(lambda: _save(db, BUILDER, uuid, {"beats": [{"id": "m", "kind": "moment", "media": picture}]})) == 422
        assert _status(lambda: _save(db, BUILDER, uuid, {"beats": [{"id": "x", "kind": "video", "title": "Watch"}]})) == 422


def test_ch72_a_moment_has_a_face_title_words_and_one_button_in_plain_or_coach_color():
    with _session() as db:
        uuid = _coach_step(db)
        moment = {"id": "m1", "kind": "moment", "title": "You did the hard part", "moment": "celebrate", "style": "coach", "heading": "You did the hard part",
                  "says": "Saying what you care about out loud isn't easy.", "button": "Keep going", "face": "cheer"}
        saved = _save(db, BUILDER, uuid, {"beats": [moment]})["script"]["beats"][0]
        assert (saved["moment"], saved["style"], saved["button"], saved["face"]) == ("celebrate", "coach", "Keep going", "cheer")
        assert _status(lambda: _save(db, BUILDER, uuid, {"beats": [{**moment, "style": "rainbow"}]})) == 422
        assert _status(lambda: _save(db, BUILDER, uuid, {"beats": [{**moment, "buttons": ["A", "B"]}]})) == 422


def test_ch76_lines_the_builder_writes_are_kept_exactly_as_written_before_and_after_the_card():
    with _session() as db:
        uuid = _coach_step(db)
        lines = ["  Which matters more to you right now? And why?  ", "Take your time…"]
        saved = _save(db, BUILDER, uuid, {"beats": [_ask(lines=lines, lines_after=["Next one's quick, I promise."])]})["script"]["beats"][0]
        assert saved["lines"] == lines and saved["lines_after"] == ["Next one's quick, I promise."]
        assert "body" not in saved


def test_ch77_a_teach_beat_keeps_background_for_questions_and_quick_replies_that_move_on():
    with _session() as db:
        uuid = _coach_step(db)
        teach = {"id": "t1", "kind": "teach", "title": "Your inner world", "lines": ["Quick idea first."], "background": "Daydreams and worries all count.",
                 "quick_replies": [{"label": "Makes sense", "moves_on": True}, {"label": "Give me an example"}], "moves_on_when_lands": True}
        saved = _save(db, BUILDER, uuid, {"beats": [teach]})["script"]["beats"][0]
        assert saved["background"] == "Daydreams and worries all count."
        assert [(reply["label"], reply["moves_on"]) for reply in saved["quick_replies"]] == [("Makes sense", True), ("Give me an example", False)]
        assert saved["moves_on_when_lands"] is True


def test_ch78_an_ask_beat_has_exactly_one_question_card_of_a_standard_type():
    with _session() as db:
        uuid = _coach_step(db)
        assert CARD_TYPES == ("pick_one", "pick_some", "sort", "scale", "match", "blanks", "picture", "own_words")
        cards = {
            "pick_one": {"choices": ["Yes", "No"]}, "pick_some": {"choices": ["A", "B", "C"], "max_picks": 2}, "sort": {"choices": ["A", "B"]},
            "scale": {"scale": {"steps": 5, "low": "Scary", "high": "Exciting"}}, "match": {"pairs": [{"left": "A", "right": "1"}, {"left": "B", "right": "2"}]},
            "blanks": {"sentence": "I feel ___ about ___.", "words": ["good", "school"]}, "picture": {}, "own_words": {"length": "sentence", "keeps": "short"},
        }
        beats = [_ask(f"ask_{kind}", {"type": kind, **fields}) for kind, fields in cards.items()]
        assert [beat["card"]["type"] for beat in _save(db, BUILDER, uuid, {"beats": beats})["script"]["beats"]] == list(cards)
        assert _status(lambda: _save(db, BUILDER, uuid, {"beats": [{k: v for k, v in _ask().items() if k != "card"}]})) == 422
        assert _status(lambda: _save(db, BUILDER, uuid, {"beats": [_ask(cards=[{"type": "picture"}])]})) == 422
        assert _status(lambda: _save(db, BUILDER, uuid, {"beats": [_ask(card={"type": "pick_some", "choices": ["Only one"]})]})) == 422
        assert _status(lambda: _save(db, BUILDER, uuid, {"beats": [_ask(card={"type": "pick_some", "choices": ["A", "B"], "max_picks": 3})]})) == 422


def test_ch83_answers_are_listed_by_their_question_and_staff_never_name_them():
    with _session() as db:
        uuid = _coach_step(db)
        beats = [_ask("a1"), _ask("a2", {"type": "own_words"}, lines=[], title="Which matters most")]
        view = _save(db, BUILDER, uuid, {"beats": beats})
        assert view["answers"] == [
            {"beat_id": "a1", "question": "When no one's around, what do you think about most?", "type": "pick_some"},
            {"beat_id": "a2", "question": "Which matters most", "type": "own_words"},
        ]
        assert _status(lambda: _save(db, BUILDER, uuid, {"beats": [_ask(answer_name="interests")]})) == 422


def test_ch84_the_coach_tab_keeps_a_brief_and_how_coach_handles_side_questions_cheers_and_quiet():
    with _session() as db:
        uuid = _coach_step(db)
        assert _get(db, BUILDER, uuid)["script"]["coach"]["side_questions"] == "brief_return"
        coach = {"brief": "Help them name what's on their mind.", "side_questions": "answer_fully", "cheers": "none", "quiet": "wait"}
        saved = _save(db, BUILDER, uuid, {"beats": [], "coach": coach})["script"]["coach"]
        assert {key: saved[key] for key in coach} == coach
        assert _status(lambda: _save(db, BUILDER, uuid, {"beats": [], "coach": {"cheers": "constantly"}})) == 422


def test_ch85_the_builder_chooses_what_coach_may_draw_on():
    with _session() as db:
        uuid = _coach_step(db)
        assert _get(db, BUILDER, uuid)["script"]["coach"]["draws_on"] == {"name_school": True, "plan_answers": True, "told_before": False}
        draws = {"name_school": False, "plan_answers": True, "told_before": True}
        assert _save(db, BUILDER, uuid, {"beats": [], "coach": {"draws_on": draws}})["script"]["coach"]["draws_on"] == draws


def test_ch83_the_starter_script_lists_its_one_question_as_an_answer():
    assert [row["type"] for row in answers(starter_script("Anything"))] == ["own_words"]


# CO-7 (DEV-307): the result card. Building it is part of building the script, so CH-70's people rules cover it; the
# test below tries saving a result card as staff who can't build plans all the same.


def _result_script(db, uuid):
    script = deepcopy(_get(db, BUILDER, uuid)["script"])
    scale = {"id": "feel", "kind": "ask", "title": "How the future feels", "lines": ["How does the future feel?"],
             "card": {"type": "scale", "scale": {"steps": 5}, "comment": "Why it feels that way"}}
    script["beats"][2:2] = [_ask(), scale]
    return script


def test_ch86_a_new_coach_activity_has_a_result_card_showing_its_question():
    with _session() as db:
        script = _get(db, BUILDER, _coach_step(db))["script"]
        ask = next(beat for beat in script["beats"] if beat["kind"] == "ask")
        assert script["result"]["title"] == "My inner world"
        assert [(section["answer"], section["look"]) for section in script["result"]["sections"]] == [(ask["id"], "words")]


def test_ch86_sections_are_made_from_answers_and_kept_in_the_order_they_are_put_on_the_card():
    with _session() as db:
        uuid = _coach_step(db)
        script = _result_script(db, uuid)
        script["result"]["sections"] = [
            {"id": "s_feel", "label": "How the future feels", "answer": "feel", "look": "gauge", "quote": "feel:comment"},
            {"id": "s_mind", "label": "On your mind", "answer": "ask_1", "look": "chips"},
        ]
        saved = _save(db, BUILDER, uuid, script)["script"]["result"]["sections"]
        assert [section["id"] for section in saved] == ["s_feel", "s_mind"]
        script["result"]["sections"].reverse()
        saved = _save(db, BUILDER, uuid, script)["script"]["result"]["sections"]
        assert [section["id"] for section in saved] == ["s_mind", "s_feel"]


def test_ch86_a_section_goes_when_its_question_is_taken_out_of_the_script():
    with _session() as db:
        uuid = _coach_step(db)
        script = _result_script(db, uuid)
        script["result"]["sections"] = [{"id": "s_feel", "answer": "feel", "look": "number", "quote": "feel:comment"}]
        script["beats"][3]["card"]["comment"] = ""
        saved = _save(db, BUILDER, uuid, script)["script"]["result"]["sections"]
        assert saved == [{"id": "s_feel", "label": "", "answer": "feel", "look": "number", "quote": None}]
        script["beats"] = [beat for beat in script["beats"] if beat["id"] != "feel"]
        assert _save(db, BUILDER, uuid, script)["script"]["result"]["sections"] == []


def test_ch87_a_rating_with_a_comment_lists_the_comment_as_an_answer_of_its_own():
    with _session() as db:
        uuid = _coach_step(db)
        script = _result_script(db, uuid)
        rows = _save(db, BUILDER, uuid, script)["answers"]
        assert {"beat_id": "feel:comment", "question": "Why it feels that way", "type": "comment"} in rows


@pytest.mark.parametrize("answer,look", [("feel", "chips"), ("feel", "words"), ("ask_1", "gauge"), ("feel:comment", "number")])
def test_ch87_looks_that_dont_fit_the_answer_are_turned_off(answer, look):
    with _session() as db:
        uuid = _coach_step(db)
        script = _result_script(db, uuid)
        script["result"]["sections"] = [{"id": "s", "answer": answer, "look": look}]
        assert _status(lambda: _save(db, BUILDER, uuid, script)) == 422


def test_ch87_a_section_quotes_only_another_answer_in_the_learners_own_words():
    with _session() as db:
        uuid = _coach_step(db)
        script = _result_script(db, uuid)
        script["result"]["sections"] = [{"id": "s", "answer": "feel", "look": "gauge", "quote": "ask_1"}]
        assert _status(lambda: _save(db, BUILDER, uuid, script)) == 422
        script["result"]["sections"] = [{"id": "s", "answer": "feel:comment", "look": "words", "quote": "feel:comment"}]
        assert _status(lambda: _save(db, BUILDER, uuid, script)) == 422


def test_ch87_there_are_no_settings_for_the_card_as_a_whole_beyond_its_title():
    with _session() as db:
        uuid = _coach_step(db)
        script = _result_script(db, uuid)
        script["result"]["theme"] = "dark"
        assert _status(lambda: _save(db, BUILDER, uuid, script)) == 422


def test_ch86_staff_without_build_plans_cannot_change_the_result_card():
    with _session() as db:
        uuid = _coach_step(db)
        script = _result_script(db, uuid)
        script["result"]["sections"] = []
        assert _status(lambda: _save(db, OTHER, uuid, script)) == 403
        assert len(_get(db, BUILDER, uuid)["script"]["result"]["sections"]) == 1
