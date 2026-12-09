"""experiences: one model for phases and the portfolio (PL-15, DEV-350)

Revision ID: d5f1b8e3a7c4
Revises: c9d3e7a1f5b2

A phase's experiences (what the learner does there: school, a job, anything else) move out of the life plan
document into the learner's experience records, the portfolio timeline entries, placed by the phase's dates
and private until the learner shows them; the plan then keeps none (src.services.experiences). Timeline
experiences already show in the phases their dates overlap. Nothing is lost; where both described the same
thing, both stay. See the counts first with ``uv run python scripts/move_experiences.py --dry-run``.

Downgrade changes nothing: the moved experiences stay on the timeline, and the plan reads them from there.
"""
import logging
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'd5f1b8e3a7c4'
down_revision: Union[str, None] = 'c9d3e7a1f5b2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

log = logging.getLogger("alembic.runtime.migration")


def upgrade() -> None:
    from sqlmodel import Session

    from src.services.experiences import move_phase_activities

    if 'lifeplan' not in sa.inspect(op.get_bind()).get_table_names():
        return
    session = Session(bind=op.get_bind())
    summary = move_phase_activities(session)
    session.flush()
    log.info("Moved experiences into one model: %s", summary)


def downgrade() -> None:
    pass
