"""A goal still waiting for its name (New goal round 1, Henry 2026-12-08).

A goal set up without a name goes live as "My new goal" so it has a title everywhere, and is marked unnamed: its
page shows the header title as an empty name field ("Name your goal"), and the phase page leaves it out of the goals
stack until it's named. Any rename, by the learner or by Coach, ends it, because the mark only counts while the title
is still the stand-in.
"""

from __future__ import annotations

UNNAMED_TITLE = "My new goal"
MARK = "unnamed"


def mark_unnamed(goal) -> None:
    """Give the goal the stand-in title and mark it as waiting for a name."""
    goal.title = UNNAMED_TITLE
    goal.details = {**(goal.details or {}), MARK: True}


def is_unnamed(goal) -> bool:
    return bool((goal.details or {}).get(MARK)) and goal.title == UNNAMED_TITLE
