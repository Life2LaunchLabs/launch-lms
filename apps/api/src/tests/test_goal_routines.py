from datetime import date, timedelta

import pytest
from fastapi import HTTPException

from src.db.goals import GoalCreate, StepCreate, StepEntryCreate
from src.services.goals import entries, goals, structure
from src.services.goals.document import upgrade_document
from src.services.goals.types import step_type
from src.services.goals.types.routine import trigger_on, triggers_back, upgrade_config
from src.tests.test_goals import LEARNER, _user

DAILY = {"cadence": "daily", "action": {"kind": "list", "target": 3, "label": "job opening"}}


def _steps(view: dict) -> list[dict]:
    return [step for stage in view["stages"] for step in stage["steps"]] + view["unstaged_steps"]


def _routine(db, config: dict | None = None, title: str = "Add job openings") -> tuple[dict, dict]:
    view = goals.create_personal_goal(db, _user(LEARNER), GoalCreate(title="Summer job"))
    view = structure.add_step(db, _user(LEARNER), view["goal_uuid"], StepCreate(type="routine", title=title, config=config or DAILY))
    return view, next(step for step in _steps(view) if step["type"] == "routine")


def _log(db, view: dict, step: dict, title: str = "Cafe on Main", **fields) -> dict:
    view = entries.add_entry(db, _user(LEARNER), view["goal_uuid"], step["step_uuid"], StepEntryCreate(kind="log", title=title, **fields))
    return next(item for item in _steps(view) if item["step_uuid"] == step["step_uuid"])


def test_config_is_checked_by_the_registry():
    routine = step_type("routine")
    assert routine.validate_config({}) == {
        "cadence": "weekly", "days": [0], "action": {"kind": "list", "target": 1, "label": "", "unit": "", "series": []},
    }
    config = routine.validate_config({"cadence": "weekly", "days": [5, 1, 1, 3, 9], "action": {"kind": "number", "target": 4, "series": ["Me", " ", "Rex", "Me"]}})
    assert config["days"] == [1, 3, 5] and config["action"]["target"] == 1 and config["action"]["series"] == ["Me", "Rex"]
    assert routine.validate_config({"cadence": "daily", "days": [3]})["days"] == []
    assert routine.validate_config({"cadence": "monthly", "days": [15, 1]})["days"] == [1, 15]
    for bad in ({"days": []}, {"cadence": "monthly", "days": [0]}, {"action": {"target": 0}}, {"target": 3}):
        with pytest.raises(HTTPException):
            routine.validate_config(bad)


def test_triggers_follow_the_cadence():
    friday = date(2026, 10, 16)
    weekly = {"cadence": "weekly", "days": [1, 3, 5]}
    assert trigger_on(weekly, friday) == friday
    assert trigger_on(weekly, friday + timedelta(days=2)) == friday
    assert triggers_back(weekly, friday, 4) == [date(2026, 10, 9), date(2026, 10, 12), date(2026, 10, 14), friday]
    monthly = {"cadence": "monthly", "days": [1, 31]}
    assert trigger_on(monthly, date(2026, 10, 16)) == date(2026, 10, 1)
    # A day past the month's end falls on its last day.
    assert trigger_on(monthly, date(2026, 11, 30)) == date(2026, 11, 30)
    assert trigger_on({"cadence": "daily"}, friday) == friday


def test_older_routines_become_weekly_on_mondays():
    assert upgrade_config({"cadence": "weekly", "target": 5, "entry_kind": "named", "item_label": "application", "follow_up": {"after_days": 7}}) == {
        "cadence": "weekly", "days": [1], "action": {"kind": "list", "target": 5, "label": "application"},
    }
    assert upgrade_config({"target": 1, "entry_kind": "count"})["action"] == {"kind": "check", "target": 1, "label": "time"}
    document = {"template": {}, "stages": [{"title": "Apply", "steps": [{"type": "routine", "title": "Apply", "config": {"target": 3, "end_after": 9}}]}]}
    upgraded = upgrade_document(document)["stages"][0]["steps"][0]["config"]
    assert step_type("routine").validate_config(upgraded)["action"]["target"] == 3


def test_coach_settings_become_a_routine_config():
    from src.services.goals.coach_tools import step_config

    assert step_config("routine", "Apply", {"cadence": "weekly", "days": [1, 3], "action_kind": "list", "action_target": 5, "action_label": "application"}) == {
        "cadence": "weekly", "days": [1, 3], "action": {"kind": "list", "target": 5, "label": "application", "unit": "", "series": []},
    }
    assert step_config("routine", "Run", {"cadence": "", "days": [], "action_kind": "", "action_target": 0, "action_label": ""}) == {
        "cadence": "weekly", "days": [0], "action": {"kind": "check", "target": 1, "label": "", "unit": "", "series": []},
    }
