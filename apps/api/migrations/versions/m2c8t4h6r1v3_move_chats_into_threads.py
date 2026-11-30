"""connect: move chats from before v0.12.0 into the new threads (C-1, DEV-248)

Revision ID: m2c8t4h6r1v3
Revises: j4t3a7m2y9q1

Messages about an organization's plan move from the learner's chat with it into the plan's thread (Staff
notes for staff-only ones), and direct chats with a team member or with staff become Earlier messages topics
in the learner's team thread or inbox (src.services.connect.move_chats). Readers stay as they were (CN-05).
Count first with scripts/move_chats.py. Downgrade leaves the messages where they are now.
"""
import logging
from typing import Sequence, Union

from alembic import op


revision: str = 'm2c8t4h6r1v3'
down_revision: Union[str, None] = 'j4t3a7m2y9q1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

log = logging.getLogger("alembic.runtime.migration")


def upgrade() -> None:
    from sqlmodel import Session

    from src.services.connect.move_chats import run

    session = Session(bind=op.get_bind())
    counts = run(session, apply=True)
    session.flush()
    log.info("Moved chats into threads: %s", counts)


def downgrade() -> None:
    pass
