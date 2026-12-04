"""plans: move every step to the one step kind (C-1, DEV-309)

Revision ID: p7s1k3n9d2m4
Revises: m2c8t4h6r1v3

Every step from before v0.13.0 (task, upload, write, event, badge, portfolio, decision, routine,
explore, resources) becomes a step with parts, an activity or a Complete… step, in plan templates
(draft, document, every published version, the library copy) and on issued goals, without losing a
learner's answer (src.services.goals.step_kinds). It runs in the migration's transaction. See the
counts first with ``uv run python scripts/move_step_kinds.py --dry-run``.

Downgrade changes nothing: the old steps can't be rebuilt from the new ones. What learners saved
stays on their progress under ``kept``.
"""
import logging
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'p7s1k3n9d2m4'
down_revision: Union[str, None] = 'm2c8t4h6r1v3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

log = logging.getLogger("alembic.runtime.migration")


def upgrade() -> None:
    from sqlmodel import Session

    from src.services.goals.step_kinds import move_all

    if 'goal_step' not in sa.inspect(op.get_bind()).get_table_names():
        return
    session = Session(bind=op.get_bind())
    summary = move_all(session)
    session.flush()
    log.info("Moved steps to the one step kind: %s", summary)


def downgrade() -> None:
    pass
