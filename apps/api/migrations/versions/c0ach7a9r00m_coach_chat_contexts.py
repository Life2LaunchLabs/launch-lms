"""Coach chat context tags: which Coach rooms list a chat (CO-1, CN-71, CN-73)

Revision ID: c0ach7a9r00m
Revises: c4n7v5gr4d3s
Create Date: 2026-11-30
"""

import sqlalchemy as sa
from alembic import op

revision = "c0ach7a9r00m"
down_revision = "c4n7v5gr4d3s"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "hubconversationcontext",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("conversation_id", sa.Integer(), sa.ForeignKey("hubconversation.id", ondelete="CASCADE"), nullable=False),
        sa.Column("context_key", sa.String(length=160), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("conversation_id", "context_key", name="uq_hubconversationcontext_key"),
    )
    op.create_index("ix_hubconversationcontext_conversation_id", "hubconversationcontext", ["conversation_id"])
    op.create_index("ix_hubconversationcontext_context_key", "hubconversationcontext", ["context_key"])


def downgrade() -> None:
    op.drop_index("ix_hubconversationcontext_context_key", table_name="hubconversationcontext")
    op.drop_index("ix_hubconversationcontext_conversation_id", table_name="hubconversationcontext")
    op.drop_table("hubconversationcontext")
