"""PL-13 threshold rules (TR-03, TR-06 to TR-10, TR-14, TR-16 to TR-18), named after the rule each test proves."""

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import SQLModel

from src.core.events.database import get_db_session
from src.db.goals import Goal
from src.db.life_plans import LifePlan, PhaseThreshold
from src.db.portfolio_people import PersonAccess, PersonLink
from src.routers import life_thresholds as router
from src.security.auth import get_current_user
from src.services import people_access
from src.services.connect import team
from src.services.life_plans import thresholds as th
from src.tests import test_goals as goal_tests
from src.tests.test_goals import ADMIN, LEARNER, OTHER, _user
from src.tests.test_portfolio_people import _session as _people_session

PHASES = [
    {"id": "senior", "title": "Senior year", "months": 10, "lines": [{"id": "l1", "cat": "food", "title": "Food", "side": "out"}], "living": "family", "place": "city:OR:portland", "activities": [{"kind": "learning"}]},
    {"id": "trades", "title": "Trades program", "after": ["senior"], "activities": [{"kind": "learning"}], "rank": 1},
    {"id": "job", "title": "Work at the shop", "after": ["senior"], "activities": [{"kind": "working"}], "rank": 0},
    {"id": "later", "title": "Later", "after": ["job"]},
]


def _session():
    """On one connection, so requests the test client runs on its own threads see the same database."""
    original = goal_tests.create_engine
    goal_tests.create_engine = lambda url, **kwargs: original(url, poolclass=StaticPool, **kwargs)
    try:
        db = _people_session()
    finally:
        goal_tests.create_engine = original
    from src.db.portfolio import Portfolio, TimelineEntry
    from src.services import experiences

    SQLModel.metadata.create_all(db.get_bind(), tables=[LifePlan.__table__, PhaseThreshold.__table__, Portfolio.__table__, TimelineEntry.__table__])  # type: ignore[attr-defined]
    db.add(LifePlan(plan_uuid="lp_1", user_id=LEARNER, document={"start": "2026-09", "phases": PHASES}, revision=1, creation_date="", update_date=""))
    db.commit()
    experiences.move_phase_activities(db)  # what each phase holds is the learner's experiences (PL-15)
    db.commit()
    return db


def _api(db, user_id: int) -> TestClient:
    app = FastAPI()
    app.include_router(router.router, prefix="/life")
    app.dependency_overrides[get_db_session] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: _user(user_id)
    return TestClient(app)


def _share_phases(db) -> None:
    """The learner switches on plans for OTHER in My people, and OTHER accepts."""
    person = people_access.add_account(PersonLink(handle="@sam"), _user(LEARNER), db)
    people_access.set_access(person["contact_uuid"], PersonAccess(plans=True), _user(LEARNER), db)
    team.answer(db, _user(OTHER), "user_2", True)


def _unlock(db, section):
    return th.unlock(db, _user(LEARNER), "senior", th.SectionBody(section=section))


def test_tr03_only_communication_is_open_at_first_and_each_section_unlocks_once_the_one_before_has_enough():
    with _session() as db:
        me = _user(LEARNER)
        view = th.get(db, me, "senior")
        assert view["unlocked"] == ["communication"] and view["next"] == "analysis" and not view["can_unlock"]
        with pytest.raises(HTTPException) as refused:
            _unlock(db, "analysis")
        assert refused.value.status_code == 409
        # A first check-in unlocks Analysis, but only when the learner chooses.
        view = th.check_in(db, me, "senior", th.CheckInBody(mood="unsure"))
        assert view["can_unlock"] and view["unlocked"] == ["communication"]
        assert _unlock(db, "analysis")["unlocked"] == ["communication", "analysis"]
        # Skipping ahead is refused.
        with pytest.raises(HTTPException):
            _unlock(db, "valuing")
        # Three answered questions unlock Synthesis; asked but unanswered ones don't count.
        for text in ("What does it cost?", "Who can I ask?", "When does it start?"):
            view = th.add_question(db, me, "senior", th.QuestionBody(text=text))
        assert not view["can_unlock"]
        for q in view["questions"]:
            view = th.answer_question(db, me, "senior", q["id"], th.AnswerBody(answer="Found it"))
        assert view["can_unlock"]
        _unlock(db, "synthesis")
        # Two options on the map unlock Valuing; a choice unlocks Execution.
        assert _unlock(db, "valuing")["next"] == "execution"
        with pytest.raises(HTTPException):
            _unlock(db, "execution")
        th.choose(db, me, "senior", th.ChoiceBody(choice="job", backup="trades"))
        assert _unlock(db, "execution")["unlocked"] == list(th.SECTIONS)


def test_tr06_check_ins_keep_mood_and_note_and_show_in_date_order():
    with _session() as db:
        me = _user(LEARNER)
        th.check_in(db, me, "senior", th.CheckInBody(mood="worried", note=" Big change "))
        view = th.check_in(db, me, "senior", th.CheckInBody(mood="hopeful"))
        assert [(c["mood"], c["note"]) for c in view["check_ins"]] == [("worried", "Big change"), ("hopeful", "")]
        assert view["check_ins"][0]["on"] <= view["check_ins"][1]["on"]


def test_tr07_a_question_takes_a_typed_answer_with_a_resource_or_insight_attached():
    with _session() as db:
        me = _user(LEARNER)
        q = th.add_question(db, me, "senior", th.QuestionBody(text="What does rent cost?"))["questions"][0]
        attached = th.Attached(kind="resource", key="res_1", title="Rent in Portland")
        view = th.answer_question(db, me, "senior", q["id"], th.AnswerBody(answer="About $900", attached=attached))
        assert view["questions"][0]["answer"] == "About $900" and view["questions"][0]["attached"]["title"] == "Rent in Portland"
        view = th.answer_question(db, me, "senior", q["id"], th.AnswerBody(detach=True))
        assert view["questions"][0]["attached"] is None
        assert th.remove_question(db, me, "senior", q["id"])["questions"] == []


def test_tr08_what_the_phase_is_missing_shows_as_a_question_from_the_phase_until_it_is_filled_in():
    with _session() as db:
        assert th.get(db, _user(LEARNER), "senior")["from_phase"] == []
        asks = th.get(db, _user(LEARNER), "job")["from_phase"]
        assert {a["key"] for a in asks} == {"budget", "living", "place"}
        # Nothing else waits on it: the learner can still check in.
        assert th.check_in(db, _user(LEARNER), "job", th.CheckInBody(mood="okay"))["can_unlock"]


def test_tr09_suggested_questions_come_from_the_options_and_drop_once_added():
    with _session() as db:
        me = _user(LEARNER)
        suggested = th.get(db, me, "senior")["suggested"]
        assert len(suggested) == 3 and suggested[0]["text"] == "What would my first year of Work at the shop pay?"
        view = th.add_question(db, me, "senior", th.QuestionBody(text=suggested[0]["text"], suggested=True))
        assert view["questions"][0]["suggested"] and suggested[0]["text"] not in [s["text"] for s in view["suggested"]]


def test_tr10_options_come_in_map_order_and_a_set_aside_one_shows_why():
    with _session() as db:
        me = _user(LEARNER)
        view = th.set_aside(db, me, "senior", th.SetAsideBody(option="trades", reason="Too far away"))
        assert [(o["id"], o["set_aside"]) for o in view["options"]] == [("job", None), ("trades", "Too far away")]
        with pytest.raises(HTTPException):
            th.set_aside(db, me, "senior", th.SetAsideBody(option="later", reason="Not after this phase"))


def test_tr14_the_celebration_shows_once_and_the_look_back_is_kept():
    with _session() as db:
        view = th.look_back(db, _user(LEARNER), "senior", th.LookBackBody(celebrated=True, look_back="Talking to my aunt"))
        assert view["celebrated"] and view["look_back"] == "Talking to my aunt"


def test_tr16_opening_at_valuing_or_execution_unlocks_the_sections_before_it():
    with _session() as db:
        view = th.open_at(db, _user(LEARNER), "senior", th.OpenAtBody(section="valuing"))
        assert view["unlocked"] == ["communication", "analysis", "synthesis", "valuing"] and view["section"] == "valuing"
        assert th.open_at(db, _user(LEARNER), "senior", th.OpenAtBody(section="execution"))["unlocked"] == list(th.SECTIONS)
        assert th.markers(db, LEARNER) == {"senior": "execution"}


def test_tr17_changing_the_choice_keeps_everything_and_flags_goals_added_for_the_old_one():
    with _session() as db:
        me = _user(LEARNER)
        db.add(Goal(id=50, goal_uuid="goal_apply", subject_user_id=LEARNER, owner_user_id=LEARNER, title="Apply to the shop"))
        db.add(Goal(id=51, goal_uuid="goal_any", subject_user_id=LEARNER, owner_user_id=LEARNER, title="Save $500"))
        db.commit()
        th.choose(db, me, "senior", th.ChoiceBody(choice="job"))
        th.add_goal(db, me, "senior", th.GoalBody(goal_uuid="goal_apply", option="job"))
        th.add_goal(db, me, "senior", th.GoalBody(goal_uuid="goal_any"))
        th.check_in(db, me, "senior", th.CheckInBody(mood="excited"))
        view = th.choose(db, me, "senior", th.ChoiceBody(choice="trades", backup="job"))
        assert [(g["goal_uuid"], g["flagged"]) for g in view["goals"]] == [("goal_apply", True), ("goal_any", False)]
        assert len(view["check_ins"]) == 1 and (view["choice"], view["backup"]) == ("trades", "job")
        with pytest.raises(HTTPException):
            th.choose(db, me, "senior", th.ChoiceBody(choice="later"))


def test_tr17_a_threshold_goal_must_be_the_learners_own():
    with _session() as db:
        db.add(Goal(id=52, goal_uuid="goal_theirs", subject_user_id=OTHER, owner_user_id=OTHER, title="Not mine"))
        db.commit()
        with pytest.raises(HTTPException) as refused:
            th.add_goal(db, _user(LEARNER), "senior", th.GoalBody(goal_uuid="goal_theirs"))
        assert refused.value.status_code == 404


def test_tr18_staff_of_the_learners_org_get_no_threshold_data():
    with _session() as db:
        th.check_in(db, _user(LEARNER), "senior", th.CheckInBody(mood="worried", note="Scared about money"))
        staff = _api(db, ADMIN)
        assert staff.get("/life/shared/user_2/thresholds/senior").status_code == 404
        # Their own threshold route reads only their own plan, never the learner's.
        assert staff.get("/life/plan/thresholds/senior").status_code == 404
        assert staff.post("/life/plan/thresholds/senior/check-ins", json={"mood": "okay"}).status_code == 404
        assert staff.get("/life/plan/thresholds").json() == {"sections": {}}


def test_tr18_a_person_the_learner_shares_phases_with_reads_it_and_cannot_change_it():
    with _session() as db:
        th.check_in(db, _user(LEARNER), "senior", th.CheckInBody(mood="hopeful", note="Excited to work"))
        sam = _api(db, OTHER)
        assert sam.get("/life/shared/user_2/thresholds/senior").status_code == 404
        _share_phases(db)
        shared = sam.get("/life/shared/user_2/thresholds/senior")
        assert shared.status_code == 200 and shared.json()["check_ins"][0]["note"] == "Excited to work"
        assert "suggested" not in shared.json()
        # Writes always go to the signed-in person's own plan, so Sam can't change the learner's threshold.
        assert sam.post("/life/plan/thresholds/senior/check-ins", json={"mood": "okay"}).status_code == 404
        assert len(th.get(db, _user(LEARNER), "senior")["check_ins"]) == 1


def test_dev362_a_person_the_learner_shares_phases_with_never_reads_the_learners_threshold_goal_names():
    """TR-18 safety rule: sharing phases doesn't let the parent read the learner's goals, so the read-only threshold
    carries no goal name or progress for them to show (the web leaves those rows out)."""
    with _session() as db:
        me = _user(LEARNER)
        db.add(Goal(id=53, goal_uuid="goal_private", subject_user_id=LEARNER, owner_user_id=LEARNER, title="Finish my FAFSA"))
        db.commit()
        th.choose(db, me, "senior", th.ChoiceBody(choice="job"))
        th.add_goal(db, me, "senior", th.GoalBody(goal_uuid="goal_private", option="trades"))
        _share_phases(db)
        shared = _api(db, OTHER).get("/life/shared/user_2/thresholds/senior")
        assert shared.status_code == 200 and shared.json()["choice"] == "job"
        assert "Finish my FAFSA" not in shared.text
        assert all(set(g) <= {"goal_uuid", "option", "flagged"} for g in shared.json()["goals"])
        # Nor does the parent's own goals route open the learner's goal.
        from src.services.goals import goals as goal_service
        with pytest.raises(HTTPException):
            goal_service.get_goal(db, _user(OTHER), "goal_private")
