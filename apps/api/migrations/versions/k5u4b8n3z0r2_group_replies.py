"""Group thread replies setting (TH-4, CN-92)

Revision ID: k5u4b8n3z0r2
Revises: j4t3a7m2y9q1
Create Date: 2026-11-30
"""

import sqlalchemy as sa
from alembic import op

revision = "k5u4b8n3z0r2"
down_revision = "j4t3a7m2y9q1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("goal_assignment", sa.Column("group_replies", sa.String(), nullable=False, server_default="staff"))


def downgrade() -> None:
    op.drop_column("goal_assignment", "group_replies")
