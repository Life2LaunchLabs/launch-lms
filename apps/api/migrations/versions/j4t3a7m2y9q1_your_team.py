"""Your team: invited people join once they accept (CN-51), and team topics name who's in them (CN-52)

Revision ID: j4t3a7m2y9q1
Revises: i9n8b0x2t0p1
Create Date: 2026-11-30
"""

import sqlalchemy as sa
from alembic import op

revision = "j4t3a7m2y9q1"
down_revision = "i9n8b0x2t0p1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Everyone already on a portfolio stays on it: only new invitations wait to be accepted.
    op.add_column("portfolioperson", sa.Column("status", sa.String(), nullable=False, server_default="active"))
    op.add_column("conversationtopic", sa.Column("everyone", sa.Boolean(), nullable=False, server_default=sa.true()))
    op.create_table(
        "conversationtopicmember",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("topic_id", sa.Integer(), sa.ForeignKey("conversationtopic.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("user.id", ondelete="CASCADE"), nullable=False),
        sa.Column("creation_date", sa.String(), nullable=False, server_default=""),
        sa.Column("update_date", sa.String(), nullable=False, server_default=""),
        sa.UniqueConstraint("topic_id", "user_id", name="uq_conversationtopicmember_topic_user"),
    )
    op.create_index("ix_conversationtopicmember_topic_id", "conversationtopicmember", ["topic_id"])
    op.create_index("ix_conversationtopicmember_user_id", "conversationtopicmember", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_conversationtopicmember_user_id", table_name="conversationtopicmember")
    op.drop_index("ix_conversationtopicmember_topic_id", table_name="conversationtopicmember")
    op.drop_table("conversationtopicmember")
    op.drop_column("conversationtopic", "everyone")
    op.drop_column("portfolioperson", "status")
