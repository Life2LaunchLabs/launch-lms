"""The step type registry: one module per type, the only place steps are validated."""

from __future__ import annotations

from fastapi import HTTPException

from src.services.goals.types.base import StepState, StepType
from src.services.goals.types.explore import Explore
from src.services.goals.types.resources import Resources
from src.services.goals.types.linked import Activity, Badge, Decision, Portfolio
from src.services.goals.types.routine import Routine
from src.services.goals.types.simple import Event, Task, Upload, Write
from src.services.goals.types.step import Complete, Step

TYPES: dict[str, StepType] = {step_type.key: step_type for step_type in (
    Step(), Activity(), Complete(), Task(), Upload(), Write(), Event(), Badge(), Portfolio(), Decision(), Routine(), Explore(), Resources(),
)}
# The kinds steps are made of since v0.13.0 (PN-10, PB-01): a step, an activity, or a Complete… step.
CURRENT_TYPES = ("step", "activity", "complete")
# Types from before the one step kind (C-1). They are read only while the move runs; every write
# path turns them into current ones first (services/goals/step_kinds.py).
LEGACY_TYPES = tuple(key for key in TYPES if key not in CURRENT_TYPES)


def step_type(key: str) -> StepType:
    found = TYPES.get(str(key or ""))
    if not found:
        raise HTTPException(status_code=422, detail=f"Unknown step type: {key}")
    return found


__all__ = ["CURRENT_TYPES", "LEGACY_TYPES", "TYPES", "StepState", "StepType", "step_type"]
