"""PL-9 (DEV-298): one kind of step in the plan builder.

Tests are named after the rules they prove (PN-10, PB-03 to PB-08, PB-31).
"""

import asyncio

import pytest
from fastapi import HTTPException
from sqlmodel import select

from src.db.learning import LearningActivity
from src.services.goals import goals, templates
from src.services.learning_documents import store
from src.services.learning_documents.models import ActivityDocumentSave
from src.tests.plan_world import _request
from src.tests.test_builtin_activities import _session
from src.tests.test_goals import ADMIN, OTHER, _issue, _published, _step, _user, LEARNER

PARTS = [
    {"key": "resume", "kind": "file", "label": "Your resume", "min": 1, "accepts": ["document"]},
    {"key": "pics", "kind": "photo", "label": "Photos of your work", "min": 3},
    {"key": "why", "kind": "text", "label": "Why this job", "max_words": 150},
    {"key": "sent", "kind": "check", "label": "I sent it", "required": False},
    {"key": "due", "kind": "date", "label": "Due"},
]


def _plan(db, *steps: dict):
    created = templates.create_template(db, _user(ADMIN), 1, {"template": {"title": "Career ready"}, "stages": [{"key": "a", "title": "Explore", "steps": list(steps)}]})
    return created["document"]["stages"][0]["steps"]


def test_pn10_pb03_a_step_asks_for_any_parts_and_at_most_one_due_date():
    with _session() as db:
        step = _plan(db, {"type": "step", "title": "Apply for a summer job", "config": {"parts": PARTS}})[0]
        assert [part["kind"] for part in step["config"]["parts"]] == ["file", "photo", "text", "check", "date"]
        # A step with no parts is done from the path.
        assert _plan(db, {"type": "step", "title": "Get a work email"})[0]["config"].get("parts", []) == []
        with pytest.raises(HTTPException):
            _plan(db, {"type": "step", "title": "Two dates", "config": {"parts": [{"key": "a", "kind": "date", "label": ""}, {"key": "b", "kind": "date", "label": ""}]}})


def test_pb04_pb05_pb06_each_part_keeps_its_label_its_count_what_it_takes_and_its_word_limit():
    with _session() as db:
        parts = _plan(db, {"type": "step", "title": "Apply for a summer job", "config": {"parts": PARTS}})[0]["config"]["parts"]
        by_key = {part["key"]: part for part in parts}
        assert by_key["resume"]["label"] == "Your resume" and by_key["resume"]["accepts"] == ["document"]
        assert by_key["pics"]["min"] == 3
        assert by_key["why"]["max_words"] == 150
        assert by_key["sent"]["required"] is False
        with pytest.raises(HTTPException):
            _plan(db, {"type": "step", "title": "Bad", "config": {"parts": [{"key": "a", "kind": "file", "label": "", "accepts": ["audio"]}]}})


def test_pb07_a_step_can_name_an_outcome_in_the_portfolio():
    with _session() as db:
        step = _plan(db, {"type": "step", "title": "Volunteer a shift", "config": {"parts": [], "outcome": {"kind": "experience"}}})[0]
        assert step["config"]["outcome"] == {"kind": "experience"}


def test_pb08_a_step_lists_links_to_look_at_and_learners_see_them():
    with _session() as db:
        look_at = [{"kind": "link", "url": "https://www.bls.gov/ooh/", "title": "Occupational Outlook Handbook"}]
        template = _published(db, {"type": "step", "title": "Read about three careers", "config": {"parts": [], "look_at": look_at}})
        goal = _issue(db, template)
        step = _step(goals.get_goal(db, _user(LEARNER), goal.goal_uuid), "Read about three careers")
        assert [(item["title"], item["url"]) for item in step["reference"]["look_at"]] == [("Occupational Outlook Handbook", "https://www.bls.gov/ooh/")]


def test_pb08_api_staff_see_which_links_the_learner_opened_and_only_the_learner_can_open_them():
    from src.services.goals import entries

    with _session() as db:
        look_at = [{"kind": "link", "url": "https://www.bls.gov/ooh/", "title": "Occupational Outlook Handbook"},
                   {"kind": "link", "url": "https://www.onetonline.org/", "title": "O*NET"}]
        goal = _issue(db, _published(db, {"type": "step", "title": "Read about three careers", "config": {"parts": [], "look_at": look_at}}))
        step_uuid = _step(goals.get_goal(db, _user(LEARNER), goal.goal_uuid), "Read about three careers")["step_uuid"]
        entries.open_look_at_link(db, _user(LEARNER), goal.goal_uuid, step_uuid, "https://www.bls.gov/ooh/")
        staff_view = _step(goals.get_goal(db, _user(ADMIN), goal.goal_uuid), "Read about three careers")
        assert [(item["title"], item["opened"]) for item in staff_view["reference"]["look_at"]] == [("Occupational Outlook Handbook", True), ("O*NET", False)]
        assert staff_view["reference"]["look_at"][0]["opened_at"]
        assert staff_view["status"] != "completed"
        # Staff opening it to check it, someone else, or a link that isn't on the step: nothing is kept.
        for someone in (ADMIN, OTHER):
            with pytest.raises(HTTPException) as refused:
                entries.open_look_at_link(db, _user(someone), goal.goal_uuid, step_uuid, "https://www.onetonline.org/")
            assert refused.value.status_code in (403, 404)
        with pytest.raises(HTTPException) as unknown:
            entries.open_look_at_link(db, _user(LEARNER), goal.goal_uuid, step_uuid, "https://example.com/elsewhere")
        assert unknown.value.status_code == 404
        assert [item["opened"] for item in _step(goals.get_goal(db, _user(LEARNER), goal.goal_uuid), "Read about three careers")["reference"]["look_at"]] == [True, False]


def test_pb31_a_built_in_activity_is_added_to_a_plan_but_its_pages_cant_be_edited_there():
    with _session() as db:
        step = _plan(db, {"type": "activity", "title": "Find your interests", "config": {"builtin": "interest_quiz"}})[0]
        activity = db.exec(select(LearningActivity).where(LearningActivity.activity_uuid == step["config"]["activity_uuid"])).one()
        current = store.envelope(db, activity)
        payload = ActivityDocumentSave(document=current["document"], base_etag=current["etag"])
        with pytest.raises(HTTPException) as refused:
            asyncio.run(store.save_activity_document(_request(), activity.activity_uuid, payload, _user(ADMIN), db))
        assert refused.value.status_code == 409 and "built-in" in str(refused.value.detail)
