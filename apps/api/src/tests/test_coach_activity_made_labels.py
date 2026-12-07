"""DEV-332: a portfolio item a coach activity makes shows each written answer's label once, as the finish screen does."""

from __future__ import annotations

import re

import pytest
from sqlmodel import select

from src.db.portfolio import ProjectItemBlock, TimelineEntry
from src.services.coach import activity_runs
from src.tests.test_coach_activity_co1_finish import _finish, _plan_that_goes_into
from src.tests.test_coach_activity_script import _session
from src.tests.test_coach_activity_thread import _coach


@pytest.fixture(autouse=True)
def _no_rate_limit(monkeypatch):
    monkeypatch.setattr(activity_runs, "_rate_limited", lambda user_id: False)


def _label_once(text: str):
    assert "Life after school: 4 of 5" in text
    assert not re.search(r"([^:\n]+): \1:", text), text


@pytest.mark.parametrize("kind", ["project", "experience"])
async def test_dev332_a_coach_activitys_portfolio_item_carries_each_label_once(kind, monkeypatch):
    _coach(monkeypatch)
    with _session() as db:
        plan = _plan_that_goes_into(db, {"kind": kind})
        await _finish(db, plan)
        if kind == "project":
            [block] = db.exec(select(ProjectItemBlock).where(ProjectItemBlock.block_type == "text")).all()
            _label_once(block.data["text"])
        else:
            [entry] = db.exec(select(TimelineEntry)).all()
            _label_once(entry.summary)
