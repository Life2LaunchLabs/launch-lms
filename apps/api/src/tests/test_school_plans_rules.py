"""PL-8 (DEV-297): a plan from the learner's school reads as theirs.

Tests are named after the rules they prove. PN-53 and PN-54 are safety rules: their API tests try
the forbidden thing as the learner on a plan an organization gave them.
"""

from src.db.goals import StepStatus
from src.db.users import User
from src.tests.test_goals import ADMIN, LEARNER, NOW, _issue, _published
from src.tests.test_own_steps_rules import _api, _by_title, _session

ESSAY = {"type": "step", "title": "Job shadow reflection", "review_required": True, "config": {"parts": [{"key": "a", "kind": "text", "label": "What surprised you"}]}}
EMAIL = {"type": "step", "title": "Get a work email"}
MEET = {"type": "step", "title": "Meet your counselor", "completed_by": "staff"}
RIVERA = 4


def _school_plan(db, **kwargs):
    db.add(User(id=RIVERA, user_uuid="user_4", username="rivera", email="r@example.com", first_name="Ms.", last_name="Rivera", creation_date=NOW, update_date=NOW))
    db.commit()
    goal = _issue(db, _published(db, ESSAY, EMAIL, MEET), **kwargs)
    return goal.goal_uuid


def _hand_in(api, goal_uuid: str, view: dict):
    step = _by_title(view, "Job shadow reflection")["step_uuid"]
    assert api.put(f"/goals/{goal_uuid}/steps/{step}/submission", json={"submission": {"answers": {"a": "The welding shop was loud."}}}).status_code == 200
    return api.put(f"/goals/{goal_uuid}/steps/{step}/status", json={"status": "completed"})


# PN-51 ---------------------------------------------------------------------------------

def test_pn51_a_step_sent_back_shows_the_reviewers_note_on_the_path():
    with _session() as db:
        goal_uuid = _school_plan(db)
        learner = _api(db, LEARNER)
        view = learner.get(f"/goals/{goal_uuid}").json()
        _hand_in(learner, goal_uuid, view)
        step = _by_title(view, "Job shadow reflection")["step_uuid"]
        sent = _api(db, ADMIN).put(f"/goals/{goal_uuid}/steps/{step}/status", json={"status": "changes_requested", "note": "Add what surprised you"})
        assert sent.status_code == 200
        shown = _by_title(learner.get(f"/goals/{goal_uuid}").json(), "Job shadow reflection")
        assert shown["state"] == "retry" and shown["reviewer_note"] == "Add what surprised you"
        assert shown["sent_back_by"]["name"]


# PN-52 ---------------------------------------------------------------------------------

def test_pn52_api_a_step_waiting_for_review_says_who_reviews_it_and_cannot_be_completed_again():
    with _session() as db:
        goal_uuid = _school_plan(db, staff_user_ids=[RIVERA])
        learner = _api(db, LEARNER)
        view = learner.get(f"/goals/{goal_uuid}").json()
        assert _hand_in(learner, goal_uuid, view).status_code == 200
        waiting = _by_title(learner.get(f"/goals/{goal_uuid}").json(), "Job shadow reflection")
        assert waiting["state"] == "waiting" and waiting["reviewer"] == {"name": "Ms. Rivera"}
        again = learner.put(f"/goals/{goal_uuid}/steps/{waiting['step_uuid']}/status", json={"status": "completed"})
        assert again.status_code in (403, 409)
        assert _by_title(learner.get(f"/goals/{goal_uuid}").json(), "Job shadow reflection")["status"] == StepStatus.SUBMITTED.value


# PN-53 ---------------------------------------------------------------------------------

def test_pn53_api_the_learner_on_a_school_plan_gets_no_staff_actions():
    with _session() as db:
        goal_uuid = _school_plan(db)
        learner = _api(db, LEARNER)
        view = learner.get(f"/goals/{goal_uuid}").json()
        assert not {"complete_restricted_objectives", "edit_structure", "edit_schedule", "edit_plan_details", "manage_people"} & set(view["capabilities"])
        email, meet = _by_title(view, "Get a work email")["step_uuid"], _by_title(view, "Meet your counselor")["step_uuid"]
        # Excusing a step, finishing a staff step and sending work back are staff actions.
        assert learner.put(f"/goals/{goal_uuid}/steps/{email}/status", json={"status": "excused"}).status_code == 403
        assert learner.put(f"/goals/{goal_uuid}/steps/{meet}/status", json={"status": "completed"}).status_code == 403
        _hand_in(learner, goal_uuid, view)
        essay = _by_title(view, "Job shadow reflection")["step_uuid"]
        assert learner.put(f"/goals/{goal_uuid}/steps/{essay}/status", json={"status": "changes_requested", "note": "Mine"}).status_code == 403


# PN-54 ---------------------------------------------------------------------------------

def test_pn54_api_learners_never_add_edit_reorder_or_delete_steps_in_a_plan_their_school_gave_them():
    with _session() as db:
        goal_uuid = _school_plan(db)
        learner = _api(db, LEARNER)
        view = learner.get(f"/goals/{goal_uuid}").json()
        step = _by_title(view, "Get a work email")["step_uuid"]
        stage = view["stages"][0]["stage_uuid"]
        assert learner.post(f"/goals/{goal_uuid}/steps", json={"type": "step", "title": "Mine", "stage_uuid": stage}).status_code == 403
        assert learner.patch(f"/goals/{goal_uuid}/steps/{step}", json={"title": "Renamed"}).status_code == 403
        assert learner.put(f"/goals/{goal_uuid}/steps/{step}/move", json={"stage_uuid": stage, "position": 0}).status_code == 403
        assert learner.delete(f"/goals/{goal_uuid}/steps/{step}").status_code == 403
        assert learner.post(f"/goals/{goal_uuid}/stages", json={"title": "My stage"}).status_code == 403
        assert learner.patch(f"/goals/{goal_uuid}/stages/{stage}", json={"title": "Renamed"}).status_code == 403
        assert learner.delete(f"/goals/{goal_uuid}/stages/{stage}").status_code == 403
        after = learner.get(f"/goals/{goal_uuid}").json()
        assert [item["title"] for item in after["stages"][0]["steps"]] == [item["title"] for item in view["stages"][0]["steps"]]
        assert all(item.get("can_change") is not True for item in after["stages"][0]["steps"])
