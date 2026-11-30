"""Inbox topics: a learner starts a topic for each subject in an organization's inbox (CN-60)

Revision ID: i9n8b0x2t0p1
Revises: t7h1r3a2d5m0
Create Date: 2026-11-30
"""

import sqlalchemy as sa
from alembic import op

revision = "i9n8b0x2t0p1"
down_revision = "t7h1r3a2d5m0"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "conversationtopic",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("topic_uuid", sa.String(), nullable=False),
        sa.Column("conversation_id", sa.Integer(), sa.ForeignKey("conversation.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(), nullable=False),
        sa.Column("created_by_user_id", sa.Integer(), sa.ForeignKey("user.id", ondelete="SET NULL"), nullable=True),
        sa.Column("creation_date", sa.String(), nullable=False, server_default=""),
        sa.Column("update_date", sa.String(), nullable=False, server_default=""),
    )
    op.create_index("ix_conversationtopic_topic_uuid", "conversationtopic", ["topic_uuid"], unique=True)
    op.create_index("ix_conversationtopic_conversation_id", "conversationtopic", ["conversation_id"])
    op.add_column("conversationmessage", sa.Column("topic_id", sa.Integer(), sa.ForeignKey("conversationtopic.id", ondelete="SET NULL"), nullable=True))
    op.create_index("ix_conversationmessage_topic_id", "conversationmessage", ["topic_id"])


def downgrade() -> None:
    op.drop_index("ix_conversationmessage_topic_id", table_name="conversationmessage")
    op.drop_column("conversationmessage", "topic_id")
    op.drop_index("ix_conversationtopic_conversation_id", table_name="conversationtopic")
    op.drop_index("ix_conversationtopic_topic_uuid", table_name="conversationtopic")
    op.drop_table("conversationtopic")
