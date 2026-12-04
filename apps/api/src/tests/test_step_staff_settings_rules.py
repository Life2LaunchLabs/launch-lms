"""PL-11 (DEV-299): each step's staff settings, and what learners never get.

Tests are named after the rules they prove (PB-10, PB-11, PB-12, PB-15, PB-16, PB-22).
"""

import json
from copy import deepcopy

import pytest
from fastapi import HTTPException

from src.services.goals import goals, plan_joining, templates
from src.tests.test_goals import ADMIN, LEARNER, _issue, _session, _step, _user

GUIDANCE = "Fits on one page and has two experiences"
GUIDE = "Run it as a 20-minute workshop in week 1"
STAFF_FILE = "https://example.org/staff-only/resume-samples.pdf"


def _doc(*stages: list[dict]) -> dict:
    return {"template": {"title": "Career ready"}, "stages": [{"key": f"s{index}", "title": f"Stage {index + 1}", "duration_weeks": 4, "steps": list(steps)} for index, steps in enumerate(stages)]}


def _resume(**extra) -> dict:
    return {"key": "resume", "type": "step", "title": "Draft your resume", "config": {"parts": [{"key": "file", "kind": "file", "label": "Your resume"}]},
            "completed_by": "learner", "review_required": True, "reviewer_guidance": GUIDANCE, "staff_guide": GUIDE,
            "staff_materials": [{"kind": "link", "url": STAFF_FILE, "title": "Resume samples"}], **extra}


def _create(db, document: dict) -> dict:
    return templates.create_template(db, _user(ADMIN), 1, document)


def _publish(db, created: dict):
    templates.publish(db, _user(ADMIN), 1, created["template_uuid"], "First")
    return templates.template_or_404(db, 1, created["template_uuid"])


def test_pb10_pb11_the_builder_picks_who_marks_it_done_and_a_learners_step_can_need_review_with_notes():
    with _session() as db:
        step = _create(db, _doc([_resume()]))["document"]["stages"][0]["steps"][0]
        assert (step["completed_by"], step["review_required"], step["reviewer_guidance"]) == ("learner", True, GUIDANCE)
        staff = _create(db, _doc([_resume(key="meet", title="Meet your counselor", completed_by="staff", review_required=False)]))["document"]["stages"][0]["steps"][0]
        assert staff["completed_by"] == "staff"
        # Review is for what a learner marks done; a step staff mark done isn't reviewed.
        with pytest.raises(HTTPException) as refused:
            _create(db, _doc([_resume(completed_by="staff")]))
        assert refused.value.status_code == 422


def test_pb12_api_a_learner_never_gets_reviewer_notes_the_staff_guide_or_staff_files():
    with _session() as db:
        template = _publish(db, _create(db, _doc([_resume()])))
        goal = _issue(db, template)
        mine = goals.get_goal(db, _user(LEARNER), goal.goal_uuid)
        text = json.dumps(mine, default=str)
        for secret in (GUIDANCE, GUIDE, STAFF_FILE):
            assert secret not in text
        assert not {"reviewer_guidance", "staff_guide", "staff_materials"} & set(_step(mine, "Draft your resume"))
        # A plan's public page shows only its outline.
        outline = json.dumps(plan_joining._outline(templates.published_version(db, template).document), default=str)
        assert not any(secret in outline for secret in (GUIDANCE, GUIDE, STAFF_FILE))
        # The template, with its staff settings, is for staff only.
        with pytest.raises(HTTPException) as refused:
            templates.get_template(db, _user(LEARNER), 1, template.template_uuid)
        assert refused.value.status_code == 403
        # Staff reviewing the learner's goal do get the notes for reviewers.
        assert _step(goals.get_goal(db, _user(ADMIN), goal.goal_uuid), "Draft your resume")["reviewer_guidance"] == GUIDANCE


def test_pb15_a_step_waits_only_on_steps_in_its_own_stage_or_an_earlier_one_and_is_due_within_its_stage():
    with _session() as db:
        pick = {"key": "pick", "type": "step", "title": "Pick three careers", "config": {"parts": []}}
        later = _create(db, _doc([pick], [_resume(after=["pick"], due_week=2)]))["document"]["stages"][1]["steps"][0]
        assert (later["after"], later["due_week"]) == (["pick"], 2)
        with pytest.raises(HTTPException) as earlier:
            _create(db, _doc([{**pick, "after": ["resume"]}], [_resume()]))
        assert earlier.value.status_code == 422 and "own stage or an earlier one" in str(earlier.value.detail)
        with pytest.raises(HTTPException) as late:
            _create(db, _doc([_resume(due_week=5)]))
        assert late.value.status_code == 422


def test_pb16_a_step_can_count_toward_requirements():
    with _session() as db:
        with pytest.raises(HTTPException) as unknown:
            _create(db, _doc([_resume(requirement_node_uuids=["node_not_in_this_org"])]))
        assert unknown.value.status_code in (404, 422)


def test_pb22_changes_save_to_the_draft_and_reach_learners_only_when_published():
    with _session() as db:
        created = _create(db, _doc([_resume()]))
        template = _publish(db, created)
        draft = deepcopy(templates.get_template(db, _user(ADMIN), 1, template.template_uuid)["document"])
        draft["stages"][0]["steps"][0]["title"] = "Draft a one-page resume"
        templates.save_template(db, _user(ADMIN), 1, template.template_uuid, draft)
        assert _step(goals.get_goal(db, _user(LEARNER), _issue(db, template).goal_uuid), "Draft your resume")
        templates.publish(db, _user(ADMIN), 1, template.template_uuid, "Second")
        republished = templates.template_or_404(db, 1, template.template_uuid)
        db.refresh(republished)
        assert _step(goals.get_goal(db, _user(LEARNER), _issue(db, republished).goal_uuid), "Draft a one-page resume")
