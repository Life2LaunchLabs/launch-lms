"""goals: remove Launch Ready completely (C-9, DEV-349)

Revision ID: c9d3e7a1f5b2
Revises: c4e8a2f6b9d1

The Product lead asked to get rid of Launch Ready (v0.13.0 review round 1, 2026-12-09): its plan and
badge go from the platform organization, the library and Discover, and learners' Launch Ready goals and
badges are deleted (src.services.goals.launch_ready_removal). Nothing else on a learner's account
changes. See the counts first with ``uv run python scripts/remove_launch_ready.py --dry-run``.

Downgrade changes nothing: what was removed can't be rebuilt.
"""
import logging
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'c9d3e7a1f5b2'
down_revision: Union[str, None] = 'c4e8a2f6b9d1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

log = logging.getLogger("alembic.runtime.migration")


def upgrade() -> None:
    from sqlmodel import Session

    from src.services.goals.launch_ready_removal import remove_launch_ready

    if 'goal_template' not in sa.inspect(op.get_bind()).get_table_names():
        return
    session = Session(bind=op.get_bind())
    summary = remove_launch_ready(session)
    session.flush()
    log.info("Removed Launch Ready: %s", summary)


def downgrade() -> None:
    pass
