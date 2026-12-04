"""Coach goal drafts: goals Coach makes with a learner in chat (DEV-305, CH-60 to CH-64)

Revision ID: e7b3c9d1a5f2
Revises: d4e8b2a6f019
Create Date: 2026-12-04
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = 'e7b3c9d1a5f2'
down_revision: Union[str, None] = 'd4e8b2a6f019'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'hubgoaldraft',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('draft_uuid', sa.String(), nullable=False),
        sa.Column('org_id', sa.Integer(), sa.ForeignKey('organization.id', ondelete='CASCADE'), nullable=False),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('user.id', ondelete='CASCADE'), nullable=False),
        sa.Column('conversation_id', sa.Integer(), sa.ForeignKey('hubconversation.id', ondelete='CASCADE'), nullable=False),
        sa.Column('message_id', sa.Integer(), sa.ForeignKey('hubconversationmessage.id', ondelete='CASCADE'), nullable=False),
        sa.Column('kind', sa.String(length=16), nullable=False),
        sa.Column('document', sa.JSON(), nullable=False),
        sa.Column('changes', sa.JSON(), nullable=False),
        sa.Column('previous_id', sa.Integer(), sa.ForeignKey('hubgoaldraft.id', ondelete='SET NULL'), nullable=True),
        sa.Column('status', sa.String(length=16), nullable=False),
        sa.Column('goal_id', sa.Integer(), sa.ForeignKey('goal.id', ondelete='SET NULL'), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
    )
    op.create_index('ix_hubgoaldraft_draft_uuid', 'hubgoaldraft', ['draft_uuid'], unique=True)
    for column in ('org_id', 'user_id', 'conversation_id', 'message_id', 'status', 'goal_id'):
        op.create_index(f'ix_hubgoaldraft_{column}', 'hubgoaldraft', [column])
    op.create_index('ix_hubgoaldraft_conversation_created', 'hubgoaldraft', ['conversation_id', 'id'])


def downgrade() -> None:
    op.drop_index('ix_hubgoaldraft_conversation_created', table_name='hubgoaldraft')
    for column in ('goal_id', 'status', 'message_id', 'conversation_id', 'user_id', 'org_id'):
        op.drop_index(f'ix_hubgoaldraft_{column}', table_name='hubgoaldraft')
    op.drop_index('ix_hubgoaldraft_draft_uuid', table_name='hubgoaldraft')
    op.drop_table('hubgoaldraft')
