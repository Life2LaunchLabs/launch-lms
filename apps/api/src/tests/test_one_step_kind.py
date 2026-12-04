"""The move to one step kind (C-1, DEV-309) and the step kinds it moves to (PN-10, PB-32 to PB-43).

Tests are named after the rules they prove. PB-42 is a safety rule: the move never drops a learner's
saved answer, and what no longer fits a part stays read-only, for the learner and staff. Its API test
tries to change or read the kept answers as the wrong person and gets nothing.
"""

from datetime import date

import pytest
from fastapi import HTTPException
from sqlmodel import select

from src.db.badges import BadgeAward
from src.db.goals import (
    Goal,
    GoalCreate,
    StepCreate,
    GoalStep,
    GoalTemplateVersion,
    StepEntry,
    StepEntryCreate,
    StepEntryUpdate,
    StepProgress,
    StepStatus,
    StepSubmission,
)
from src.db.learning import LearningActivity, LearningResponseAttempt, LearningRun
from src.db.media import MediaAsset
from src.db.portfolio import ProjectItem
from src.services.goals import entries, goals, structure, templates
from src.services.goals.step_kinds import convert_spec, move_all
from src.services.goals.types.resources import StepResourceVisit
from src.tests.test_goals import ADMIN, LEARNER, NOW, OTHER, _document, _issue, _published, _status, _step, _user
from src.db.resources import Resource
from src.tests.test_portfolio_steps import _portfolio
from src.tests.test_portfolio_steps import _session as _portfolio_session


def _session():
    # Moved steps show their library resources to look at, so the resource table is there too.
    db = _portfolio_session()
    Resource.__table__.create(db.get_bind(), checkfirst=True)
    return db

LEGACY = [
    {"key": "t1", "type": "task", "title": "Build it", "config": {"photo": True, "ask": True, "list": {"label": "Parts", "target": 2}}},
    {"key": "u1", "type": "upload", "title": "Documents", "config": {"slots": [
        {"key": "resume", "label": "Resume", "kinds": ["document"]}, {"key": "pic", "label": "Photo", "kinds": ["image"]},
        {"key": "site", "label": "Site", "kinds": ["link"], "optional": True}]}},
    {"key": "w1", "type": "write", "title": "Essay", "config": {"prompt": "Why this school?", "max_words": 100}},
    {"key": "e1", "type": "event", "title": "Career fair", "config": {"date": "2026-12-20", "start_time": "10:00:00", "end_time": "12:00:00", "place": "Gym", "url": "https://fair.example.org", "rsvp": True}},
    {"key": "p1", "type": "portfolio", "title": "Show a project", "config": {"part": "projects", "count": 1, "filter": None}},
    {"key": "d1", "type": "decision", "title": "Pick a path", "config": {"question": "Which path?", "options": [{"key": "a", "label": "College"}, {"key": "b", "label": "Work"}], "allow_other": True}},
    {"key": "r1", "type": "routine", "title": "Apply to jobs", "config": {"cadence": "weekly", "days": [1], "action": {"kind": "list", "target": 2, "label": "applications"}}},
    {"key": "x1", "type": "explore", "title": "Look around", "config": {"question": "What did you find?", "suggestions": [{"resource_uuid": "res_1", "title": "Guide"}]}},
    {"key": "s1", "type": "resources", "title": "Read these", "config": {"resources": [{"resource_uuid": "res_1", "title": "Guide"}], "required": 1}},
]


def _placeholder(spec: dict) -> dict:
    return {"key": spec["key"], "type": "step", "title": spec["title"]}


def _asset(db, uuid: str, media_type: str = "document") -> None:
    db.add(MediaAsset(asset_uuid=uuid, owner_user_id=LEARNER, owner_type="user", media_type=media_type, source_type="upload", filename=f"{uuid}.pdf",
                      url=f"https://files.example.com/{uuid}", creation_date=NOW, update_date=NOW))
    db.commit()


def _entry(db, step: GoalStep, kind: str, title: str, slot: str | None = None, **fields) -> StepEntry:
    entry = StepEntry(entry_uuid=f"step_entry_{step.template_key}_{title}", step_id=int(step.id), kind=kind, slot=slot, title=title,  # type: ignore[arg-type]
                      creation_date=NOW, update_date=NOW, **fields)
    db.add(entry)
    return entry


def _progress(db, step: GoalStep, status: str = "in_progress", **fields) -> None:
    db.add(StepProgress(progress_uuid=f"step_progress_{step.template_key}", step_id=int(step.id), status=status, creation_date=NOW, update_date=NOW, **fields))


def _legacy_world(db):
    """A published plan whose steps, in the template and on an issued goal, are of the old types, with a learner's answers on them."""
    badge_plan = templates.create_template(db, _user(ADMIN), 1, {**_document({"type": "step", "title": "Take the class"}), "badge": {"kind": "Badge", "name": "First Aid"}})
    templates.publish(db, _user(ADMIN), 1, badge_plan["template_uuid"], "First")
    badge_plan = templates.template_or_404(db, 1, badge_plan["template_uuid"])
    legacy = [*LEGACY, {"key": "b1", "type": "badge", "title": "Earn First Aid", "config": {"template_uuid": badge_plan.template_uuid}}]
    plan = _published(db, *[_placeholder(spec) for spec in legacy])
    goal = _issue(db, plan)
    document = {**plan.document, "stages": [{**plan.document["stages"][0], "steps": legacy}]}
    plan.document = document
    db.add(plan)
    version = db.get(GoalTemplateVersion, plan.published_version_id)
    version.document = document
    db.add(version)
    steps = {step.template_key: step for step in db.exec(select(GoalStep).where(GoalStep.goal_id == goal.id)).all()}
    for spec in legacy:
        step = steps[spec["key"]]
        step.type, step.config = spec["type"], spec["config"]
        db.add(step)
    db.commit()
    _asset(db, "asset_photo", "image")
    _asset(db, "asset_resume")
    # What the learner saved, in each old type's shape.
    _progress(db, steps["t1"], answer="It rolls")
    _entry(db, steps["t1"], "item", "Wheel")
    _entry(db, steps["t1"], "item", "Axle")
    _entry(db, steps["t1"], "file", "car.jpg", asset_id=1)
    _entry(db, steps["u1"], "file", "resume.pdf", slot="resume", asset_id=2)
    _entry(db, steps["u1"], "link", "My site", slot="site", url="https://lee.dev")
    _progress(db, steps["w1"], submission={"text": "It is close to home."})
    _progress(db, steps["e1"], submission={"rsvp": "yes"})
    _progress(db, steps["d1"], status="completed", submission={"choices": ["a"], "other": "Gap year"}, completed_at=None)
    _entry(db, steps["r1"], "log", "Cafe on Main", period_start=date(2026, 11, 30))
    _progress(db, steps["x1"], answer="Three good programs")
    _entry(db, steps["x1"], "note", "A board note", note="A board note")
    _entry(db, steps["s1"], "resource", "Guide", resource_uuid="res_1", data={"opens": 2})
    db.add(BadgeAward(award_uuid="award_1", template_id=badge_plan.id, user_id=LEARNER, achievement={"name": "First Aid"}, earned_on=date(2026, 11, 1), creation_date=NOW, update_date=NOW))
    portfolio = _portfolio(db)
    db.add(ProjectItem(project_uuid="prj_a", portfolio_id=portfolio.id, title="Robot", slug="robot", creation_date="", update_date="a"))
    db.commit()
    return plan, goal, badge_plan


def _by_key(db, goal: Goal) -> dict[str, GoalStep]:
    return {step.template_key: step for step in db.exec(select(GoalStep).where(GoalStep.goal_id == goal.id)).all()}


def _view_steps(view: dict) -> dict[str, dict]:
    return {step["title"]: step for stage in view["stages"] for step in stage["steps"]}


# C-1: per old type ---------------------------------------------------------------

def test_c1_each_old_type_becomes_a_step_an_activity_or_a_complete_step():
    converted = {spec["key"]: convert_spec(spec) for spec in LEGACY}
    assert converted["t1"]["type"] == "step" and [part["kind"] for part in converted["t1"]["config"]["parts"]] == ["photo", "text", "text"]
    assert [(part["key"], part["kind"], part["required"]) for part in converted["u1"]["config"]["parts"]] == [
        ("resume", "file", True), ("pic", "photo", True), ("site", "file", False)]
    assert converted["u1"]["config"]["parts"][2]["accepts"] == ["link"]
    assert converted["w1"]["config"]["parts"] == [{"key": "answer", "kind": "text", "label": "Why this school?", "required": True, "max_words": 100}]
    event = converted["e1"]
    assert event["config"]["due_date"] == "2026-12-20" and "Time: 10:00 to 12:00" in event["description"] and "Place: Gym" in event["description"]
    assert "Link: https://fair.example.org" in event["description"] and "rsvp" not in event["config"]
    assert converted["p1"]["type"] == "complete" and converted["p1"]["config"]["kind"] == "portfolio" and converted["p1"]["config"]["part"] == "projects"
    assert converted["d1"]["type"] == "activity" and converted["d1"]["decision"]["question"] == "Which path?"
    assert converted["r1"]["type"] == "step" and "every week (Monday): 2 applications" in converted["r1"]["description"]
    assert converted["x1"]["config"]["look_at"] == [{"kind": "resource", "resource_uuid": "res_1", "title": "Guide"}]
    assert converted["s1"]["config"]["parts"] == [] and converted["s1"]["config"]["look_at"][0]["resource_uuid"] == "res_1"
    # Steps already of today's kind are left as they are.
    current = {"type": "step", "title": "Visit", "config": {"parts": []}}
    assert convert_spec(current) is current


def test_c1_the_dry_run_counts_each_old_type_and_changes_nothing():
    with _session() as db:
        plan, goal, _ = _legacy_world(db)
        summary = move_all(db, dry_run=True)
        db.rollback()
        expected = {"badge": 1, "decision": 1, "event": 1, "explore": 1, "portfolio": 1, "resources": 1, "routine": 1, "task": 1, "upload": 1, "write": 1}
        assert summary["templates"] == expected and summary["goal_steps"] == expected
        assert summary["answers_kept"] == 5 and summary["dry_run"] is True
        assert {step.type for step in _by_key(db, goal).values()} == set(expected)


def test_c1_templates_versions_and_goals_all_move_and_learners_who_already_had_enough_get_it_done():
    with _session() as db:
        plan, goal, badge_plan = _legacy_world(db)
        summary = move_all(db)
        db.commit()
        assert summary["goal_steps"]["task"] == 1 and summary["activities_made"] >= 1
        db.refresh(plan)
        for document in (plan.document, db.get(GoalTemplateVersion, plan.published_version_id).document):
            assert {step["type"] for stage in document["stages"] for step in stage["steps"]} == {"step", "activity", "complete"}
        steps = _by_key(db, goal)
        assert {step.type for step in steps.values()} == {"step", "activity", "complete"}
        assert steps["e1"].due_date == date(2026, 12, 20)
        assert steps["b1"].badge_template_id == badge_plan.id
        view = _view_steps(goals.get_goal(db, _user(LEARNER), goal.goal_uuid))
        # Learners who already held the badge, or had enough in their portfolio, have the moved step done.
        assert view["Earn First Aid"]["status"] == "completed" and view["Show a project"]["status"] == "completed"
        # Answers that fit a part are in it.
        assert view["Essay"]["submission"]["answers"] == {"answer": "It is close to home."}
        assert view["Build it"]["submission"]["answers"] == {"answer": "It rolls", "list": "Wheel\nAxle"}
        assert {entry["slot"] for entry in view["Build it"]["entries"] if entry["kind"] == "file"} == {"photo"}
        assert view["Look around"]["submission"]["answers"] == {"answer": "Three good programs"}
        # The move runs once: a second run finds nothing to move.
        assert move_all(db, dry_run=True)["goal_steps"] == {}


def test_c1_a_decision_becomes_a_one_question_activity_whose_answers_are_the_choices_made():
    with _session() as db:
        plan, goal, _ = _legacy_world(db)
        move_all(db)
        db.commit()
        step = _by_key(db, goal)["d1"]
        activity = db.get(LearningActivity, step.activity_id)
        assert activity.title == "Pick a path" and step.config["activity_uuid"] == activity.activity_uuid
        run = db.exec(select(LearningRun).where(LearningRun.goal_step_id == step.id)).one()
        assert run.user_id == LEARNER and str(getattr(run.status, "value", run.status)) == "completed"
        attempt = db.exec(select(LearningResponseAttempt).where(LearningResponseAttempt.run_id == run.id)).one()
        assert attempt.answer == {"option_ids": ["a"], "other": "Gap year"} and attempt.result["selected_labels"] == ["College", "Gap year"]
        # The template's activity is its own working copy; the published version plays a frozen one.
        version_step = db.get(GoalTemplateVersion, plan.published_version_id).document["stages"][0]["steps"][5]
        frozen = db.exec(select(LearningActivity).where(LearningActivity.activity_uuid == version_step["config"]["activity_uuid"])).one()
        assert frozen.frozen_from_id is not None and step.activity_id == frozen.id


# PB-40, PB-41: marks for builders ---------------------------------------------

def test_pb40_pb41_changed_steps_are_marked_on_the_plan_with_what_they_were_and_what_changed():
    with _session() as db:
        plan, goal, _ = _legacy_world(db)
        move_all(db)
        db.commit()
        db.refresh(plan)
        marks = {step["key"]: (step["config"].get("moved") or {}) for stage in plan.document["stages"] for step in stage["steps"]}
        # Task, upload, write and activity aren't marked; the badge's plan isn't in Discover, so it is.
        assert not marks["t1"] and not marks["u1"] and not marks["w1"]
        assert {key for key, mark in marks.items() if mark} == {"e1", "p1", "d1", "r1", "x1", "s1", "b1"}
        assert marks["e1"]["from_type"] == "event" and "RSVP and add to calendar retired" in marks["e1"]["changes"]
        assert "The other plan isn't in Discover any more" in marks["b1"]["changes"]
        # Learners' goals carry no marks.
        assert not any((step.config or {}).get("moved") for step in _by_key(db, goal).values())


def test_c1_a_step_sent_in_an_old_type_today_is_of_the_one_kind_with_nothing_to_confirm():
    with _session() as db:
        created = templates.create_template(db, _user(ADMIN), 1, _document({"type": "event", "title": "Fair", "config": {"date": "2026-12-20", "place": "Gym"}}))
        step = created["document"]["stages"][0]["steps"][0]
        assert step["type"] == "step" and step["config"]["due_date"] == "2026-12-20" and "moved" not in step["config"]
        assert step["description"] == "Place: Gym"


# PB-42 (safety): the move never drops a learner's saved answer ----------------

def test_pb42_every_saved_answer_survives_the_move_for_the_learner_and_staff():
    with _session() as db:
        _plan, goal, _ = _legacy_world(db)
        before = {row.entry_uuid for row in db.exec(select(StepEntry)).all()}
        move_all(db)
        db.commit()
        assert {row.entry_uuid for row in db.exec(select(StepEntry)).all()} == before
        for viewer in (LEARNER, ADMIN):
            view = _view_steps(goals.get_goal(db, _user(viewer), goal.goal_uuid))
            assert view["Essay"]["submission"]["kept"] == {"from_type": "write", "submission": {"text": "It is close to home."}, "answer": ""}
            assert view["Career fair"]["submission"]["kept"]["submission"] == {"rsvp": "yes"}
            assert view["Build it"]["submission"]["kept"]["answer"] == "It rolls"
            assert view["Look around"]["submission"]["kept"]["answer"] == "Three good programs"
            assert view["Pick a path"]["submission"]["kept"]["submission"] == {"choices": ["a"], "other": "Gap year"}
            assert [entry["title"] for entry in view["Apply to jobs"]["entries"]] == ["Cafe on Main"]
            assert [entry["title"] for entry in view["Look around"]["entries"]] == ["A board note"]
            assert [entry["title"] for entry in view["Build it"]["entries"]] == ["Wheel", "Axle", "car.jpg"]
            assert [(entry["slot"], entry["title"]) for entry in view["Documents"]["entries"]] == [("resume", "resume.pdf"), ("site", "My site")]
            assert view["Read these"]["entries"][0]["data"] == {"opens": 2}


def test_pb42_kept_answers_are_read_only_and_the_wrong_person_gets_nothing():
    with _session() as db:
        _plan, goal, _ = _legacy_world(db)
        move_all(db)
        db.commit()
        view = _view_steps(goals.get_goal(db, _user(LEARNER), goal.goal_uuid))
        routine, essay = view["Apply to jobs"], view["Essay"]
        log = routine["entries"][0]["entry_uuid"]
        # The learner can't change or remove what was kept.
        for change in (
            lambda who: entries.delete_entry(db, _user(who), goal.goal_uuid, routine["step_uuid"], log),
            lambda who: entries.update_entry(db, _user(who), goal.goal_uuid, routine["step_uuid"], log, StepEntryUpdate(title="Changed")),
        ):
            for who in (LEARNER, ADMIN):
                with pytest.raises(HTTPException) as refused:
                    change(who)
                assert refused.value.status_code == 409
        # Saving the step's answers never overwrites what was kept, even when asked to.
        goals.save_submission(db, _user(LEARNER), goal.goal_uuid, essay["step_uuid"], StepSubmission(submission={"answers": {"answer": "New"}, "kept": {}}))
        saved = _view_steps(goals.get_goal(db, _user(LEARNER), goal.goal_uuid))["Essay"]["submission"]
        assert saved["answers"] == {"answer": "New"} and saved["kept"]["submission"] == {"text": "It is close to home."}
        # Another learner can't read the goal or touch its kept answers.
        with pytest.raises(HTTPException) as hidden:
            goals.get_goal(db, _user(OTHER), goal.goal_uuid)
        assert hidden.value.status_code == 404
        with pytest.raises(HTTPException) as hidden:
            goals.save_submission(db, _user(OTHER), goal.goal_uuid, essay["step_uuid"], StepSubmission(submission={"answers": {"answer": "Mine"}}))
        assert hidden.value.status_code in (403, 404)
        with pytest.raises(HTTPException) as hidden:
            entries.delete_entry(db, _user(OTHER), goal.goal_uuid, routine["step_uuid"], log)
        assert hidden.value.status_code in (403, 404)
        assert db.exec(select(StepEntry).where(StepEntry.entry_uuid == log)).one().title == "Cafe on Main"


# Complete… steps (PB-32 to PB-38) -----------------------------------------------

def test_pb38_a_complete_step_for_a_plan_without_a_badge_finishes_when_the_learner_finishes_that_plan():
    with _session() as db:
        other = _published(db, {"type": "step", "title": "Do the thing"})
        uses = _issue(db, _published(db, {"type": "complete", "title": "Finish Do the thing first", "config": {"kind": "plan", "template_uuid": other.template_uuid}},
                                     {"type": "step", "title": "Then this"}))
        step = _step(goals.get_goal(db, _user(LEARNER), uses.goal_uuid), "Finish Do the thing first")
        with pytest.raises(HTTPException, match="finish on their own"):
            _status(db, LEARNER, uses, step, StepStatus.COMPLETED)
        other_goal = _issue(db, other)
        _status(db, LEARNER, other_goal, _step(goals.get_goal(db, _user(LEARNER), other_goal.goal_uuid), "Do the thing"), StepStatus.COMPLETED)
        step = _step(goals.get_goal(db, _user(LEARNER), uses.goal_uuid), "Finish Do the thing first")
        assert step["status"] == "completed" and step["completion_method"] == "auto"


def test_pb38_a_complete_step_for_a_plan_with_a_badge_waits_for_the_badge():
    with _session() as db:
        created = templates.create_template(db, _user(ADMIN), 1, {**_document({"type": "step", "title": "Take the class"}), "badge": {"kind": "Badge", "name": "First Aid"}})
        templates.publish(db, _user(ADMIN), 1, created["template_uuid"], "First")
        plan = templates.template_or_404(db, 1, created["template_uuid"])
        uses = _issue(db, _published(db, {"type": "complete", "title": "Earn the First Aid badge", "config": {"kind": "plan", "template_uuid": plan.template_uuid}},
                                     {"type": "step", "title": "Volunteer"}))
        badge_goal = _issue(db, plan)
        _status(db, LEARNER, badge_goal, _step(goals.get_goal(db, _user(LEARNER), badge_goal.goal_uuid), "Take the class"), StepStatus.COMPLETED)
        assert db.exec(select(BadgeAward).where(BadgeAward.user_id == LEARNER)).one()
        assert _step(goals.get_goal(db, _user(LEARNER), uses.goal_uuid), "Earn the First Aid badge")["status"] == "completed"


def test_pb32_a_complete_step_names_its_target_and_takes_no_parts():
    with _session() as db:
        for bad, message in (({"kind": "plan"}, "pick the plan"), ({"kind": "portfolio"}, "pick what to add"), ({"kind": "phase"}, "pick what to finish"),
                             ({"kind": "plan", "template_uuid": "nope"}, "Plan not found")):
            with pytest.raises(HTTPException, match=message):
                templates.create_template(db, _user(ADMIN), 1, _document({"type": "complete", "title": "Do it", "config": bad}))
        with pytest.raises(HTTPException):
            templates.create_template(db, _user(ADMIN), 1, _document({"type": "complete", "title": "Do it", "config": {"kind": "portfolio", "part": "projects", "parts": []}}))


# PN-10, PN-22 and PB-08 ----------------------------------------------------------

def test_pn22_a_step_with_no_parts_is_completed_straight_from_the_path():
    with _session() as db:
        view = goals.create_personal_goal(db, _user(LEARNER), GoalCreate(title="Summer"))
        view = structure.add_step(db, _user(LEARNER), view["goal_uuid"], StepCreate(type="step", title="Call grandma"))
        goal = db.exec(select(Goal).where(Goal.goal_uuid == view["goal_uuid"])).one()
        step = next(item for item in [*(item for stage in view["stages"] for item in stage["steps"]), *view["unstaged_steps"]])
        assert step["config"]["parts"] == []
        after = _status(db, LEARNER, goal, step, StepStatus.COMPLETED)
        assert [item["status"] for item in [*(item for stage in after["stages"] for item in stage["steps"]), *after["unstaged_steps"]]] == ["completed"]


def test_pb08_staff_see_which_things_to_look_at_the_learner_opened():

    with _session() as db:
        goal = _issue(db, _published(db, {"type": "step", "title": "Read up", "config": {"look_at": [{"kind": "resource", "resource_uuid": "res_1", "title": "Guide"},
                                                                                                   {"kind": "link", "url": "https://example.org", "title": "Site"}]}}))
        step = _step(goals.get_goal(db, _user(LEARNER), goal.goal_uuid), "Read up")
        # The card lists both; a resource no longer in the library keeps the title the step saved.
        assert [(item["title"], item["missing"]) for item in step["reference"]["look_at"]] == [("Guide", True), ("Site", False)]
        entries.visit_resource(db, _user(LEARNER), goal.goal_uuid, step["step_uuid"], "res_1", StepResourceVisit(opened=True))
        staff = _step(goals.get_goal(db, _user(ADMIN), goal.goal_uuid), "Read up")
        assert [(entry["resource_uuid"], entry["data"]["opens"]) for entry in staff["entries"]] == [("res_1", 1)]
        # Opening it doesn't finish the step, and staff opening a link changes nothing.
        assert staff["status"] == "in_progress"
        with pytest.raises(HTTPException):
            entries.visit_resource(db, _user(ADMIN), goal.goal_uuid, step["step_uuid"], "res_1", StepResourceVisit(opened=True))
        with pytest.raises(HTTPException):
            entries.visit_resource(db, _user(LEARNER), goal.goal_uuid, step["step_uuid"], "res_9", StepResourceVisit(opened=True))


def test_pn10_a_photo_part_takes_files_only_and_a_file_part_takes_links_only_when_it_says_so():
    with _session() as db:
        goal = _issue(db, _published(db, {"type": "step", "title": "Show it", "config": {"parts": [{"key": "pic", "kind": "photo", "label": "Photo"},
                                                                                                    {"key": "doc", "kind": "file", "label": "Doc", "accepts": ["document"]}]}}))
        step = _step(goals.get_goal(db, _user(LEARNER), goal.goal_uuid), "Show it")
        for slot in ("pic", "doc"):
            with pytest.raises(HTTPException, match="takes files"):
                entries.add_entry(db, _user(LEARNER), goal.goal_uuid, step["step_uuid"], StepEntryCreate(kind="link", slot=slot, url="https://x.dev"))
