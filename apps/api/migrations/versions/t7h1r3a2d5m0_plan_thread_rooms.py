"""Plan thread rooms: when each member could first read each room (CN-05), and helpers staff approved for the Main thread (CN-42)

Revision ID: t7h1r3a2d5m0
Revises: c0ach7a9r00m
Create Date: 2026-11-30
"""

import sqlalchemy as sa
from alembic import op

revision = "t7h1r3a2d5m0"
down_revision = "c0ach7a9r00m"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("conversationmember", sa.Column("room_since", sa.JSON(), nullable=True))
    op.add_column("plancollaborator", sa.Column("in_main", sa.Boolean(), nullable=False, server_default=sa.false()))
    # Helpers already on an organization's plan were approved by its staff the old way: they keep the Main thread.
    op.execute(
        """
        UPDATE plancollaborator SET in_main = TRUE
        WHERE active = TRUE AND goal_id IN (
            SELECT id FROM goal WHERE ownership = 'external' AND source IN ('assignment', 'joined')
        )
        """
    )


def downgrade() -> None:
    op.drop_column("plancollaborator", "in_main")
    op.drop_column("conversationmember", "room_since")
