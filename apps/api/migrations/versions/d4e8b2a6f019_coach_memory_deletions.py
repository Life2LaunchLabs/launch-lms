"""Coach memory deletions: a record of each fact a learner deletes (C-4, CH-40)

Revision ID: d4e8b2a6f019
Revises: c0a7f4e2b913
Create Date: 2026-12-04
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = 'd4e8b2a6f019'
down_revision: Union[str, None] = 'c0a7f4e2b913'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'hubmemorydeletion',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('org_id', sa.Integer(), sa.ForeignKey('organization.id', ondelete='CASCADE'), nullable=False),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('user.id', ondelete='CASCADE'), nullable=False),
        sa.Column('key_hash', sa.String(length=64), nullable=False),
        sa.Column('deleted_from', sa.String(length=16), nullable=False),
        sa.Column('deleted_at', sa.DateTime(), nullable=False),
    )
    op.create_index('ix_hubmemorydeletion_org_id', 'hubmemorydeletion', ['org_id'])
    op.create_index('ix_hubmemorydeletion_user_id', 'hubmemorydeletion', ['user_id'])
    op.create_index('ix_hubmemorydeletion_deleted_at', 'hubmemorydeletion', ['deleted_at'])
    op.create_index('ix_hubmemorydeletion_owner_key', 'hubmemorydeletion', ['org_id', 'user_id', 'key_hash'])


def downgrade() -> None:
    op.drop_index('ix_hubmemorydeletion_owner_key', table_name='hubmemorydeletion')
    op.drop_index('ix_hubmemorydeletion_deleted_at', table_name='hubmemorydeletion')
    op.drop_index('ix_hubmemorydeletion_user_id', table_name='hubmemorydeletion')
    op.drop_index('ix_hubmemorydeletion_org_id', table_name='hubmemorydeletion')
    op.drop_table('hubmemorydeletion')
