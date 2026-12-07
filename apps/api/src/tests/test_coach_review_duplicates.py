"""DEV-326 (CO-5): a kept or dropped suggestion takes its near-twins with it, and each row shows one change per field."""

from __future__ import annotations

import pytest
from fastapi import HTTPException

from src.services import hub_edit_runs
from src.services.goals.coach_sessions import goal_suggestions, start_goal_session
from src.services.goals.coach_tools import STEP_CHANGES_TOOL, parse_goal_tool_call, record_goal_proposals
from src.tests.test_goal_coach import _changes, _goal_session
from src.tests.test_goals import LEARNER, OTHER, _session


def _renames(db, run_uuid, step_uuid, *titles, description=None):
    items = [{"step_id": step_uuid, "title": title, "reason": "Clearer"} for title in titles]
    if description:
        items.append({"step_id": step_uuid, "description": description, "reason": "More detail"})
    return record_goal_proposals(db, run_uuid, [parse_goal_tool_call(STEP_CHANGES_TOOL, _changes(steps=items))])


def _waiting(db, goal_uuid):
    return [change for run in goal_suggestions(db, 1, LEARNER, goal_uuid) for operation in run["operations"] for change in operation.get("changes", [])]


def _decide(db, run_uuid, change, status):
    hub_edit_runs.save_object_state(db, run_uuid=run_uuid, org_id=1, user_id=LEARNER, object_key=change["local_id"], object_type="step",
                                    current_fields={"title": change.get("title") or ""}, proposal_fields={}, status=status)


def test_dev326_two_renames_of_one_step_show_as_one(monkeypatch):
    with _session() as db:
        goal_uuid, step_uuid = _goal_session(db, monkeypatch)
        run = start_goal_session(db, org_id=1, user_id=LEARNER, goal_uuid=goal_uuid)
        _renames(db, run["run_uuid"], step_uuid, "Compare three insurance quotes for my car", "Compare three car insurance quotes")
        assert [change["title"] for change in _waiting(db, goal_uuid)] == ["Compare three car insurance quotes"]


@pytest.mark.parametrize("status", ["saved", "cancelled"])
def test_dev326_keeping_or_dropping_a_rename_leaves_no_second_rename_on_the_step(status, monkeypatch):
    with _session() as db:
        goal_uuid, step_uuid = _goal_session(db, monkeypatch)
        run = start_goal_session(db, org_id=1, user_id=LEARNER, goal_uuid=goal_uuid)
        _renames(db, run["run_uuid"], step_uuid, "Compare three insurance quotes for my car")
        _renames(db, run["run_uuid"], step_uuid, "Compare three car insurance quotes", description="Get quotes from three companies.")
        shown = _waiting(db, goal_uuid)
        rename = next(change for change in shown if change.get("title"))
        _decide(db, run["run_uuid"], rename, status)
        # The rename's twin from the earlier turn doesn't come back; the description change, a different field, stays.
        assert [(change.get("title"), change.get("description")) for change in _waiting(db, goal_uuid)] == [(None, "Get quotes from three companies.")]


def test_dev326_a_rename_coach_suggests_after_the_learner_decided_still_shows(monkeypatch):
    with _session() as db:
        goal_uuid, step_uuid = _goal_session(db, monkeypatch)
        run = start_goal_session(db, org_id=1, user_id=LEARNER, goal_uuid=goal_uuid)
        _renames(db, run["run_uuid"], step_uuid, "Compare quotes")
        _decide(db, run["run_uuid"], _waiting(db, goal_uuid)[0], "cancelled")
        _renames(db, run["run_uuid"], step_uuid, "Call two insurance companies")
        assert [change["title"] for change in _waiting(db, goal_uuid)] == ["Call two insurance companies"]


def test_dev326_another_learner_cannot_read_the_suggestions(monkeypatch):
    with _session() as db:
        goal_uuid, step_uuid = _goal_session(db, monkeypatch)
        run = start_goal_session(db, org_id=1, user_id=LEARNER, goal_uuid=goal_uuid)
        _renames(db, run["run_uuid"], step_uuid, "Compare quotes")
        with pytest.raises(HTTPException) as error:
            goal_suggestions(db, 1, OTHER, goal_uuid)
        assert error.value.status_code == 404
