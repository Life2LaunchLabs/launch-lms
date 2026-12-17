"""Coach playbook matching by meaning (CO-11, DEV-374)

Use when lines get stored embeddings (coach_embedding, by the wording's hash), the policy gets its
matching settings, and Coach's replies record which playbooks went in with their scores.

Revision ID: c4e9a1f7b2d6
Revises: b7c1d9e3f5a2
Create Date: 2026-12-17
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = 'c4e9a1f7b2d6'
down_revision: Union[str, None] = 'b7c1d9e3f5a2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'coach_embedding',
        sa.Column('text_hash', sa.String(length=64), primary_key=True),
        sa.Column('model', sa.String(length=100), primary_key=True),
        sa.Column('vector', sa.JSON(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
    )
    op.add_column('coach_policy', sa.Column('matching', sa.JSON(), nullable=False, server_default='{}'))
    op.add_column('hubconversationmessage', sa.Column('coach_trace', sa.JSON(), nullable=True))


def downgrade() -> None:
    op.drop_column('hubconversationmessage', 'coach_trace')
    op.drop_column('coach_policy', 'matching')
    op.drop_table('coach_embedding')
