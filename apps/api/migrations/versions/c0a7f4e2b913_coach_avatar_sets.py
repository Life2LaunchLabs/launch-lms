"""coach: uploaded avatar sets for Coach's face (CO-2, DEV-302, CH-50/CH-51)

Revision ID: c0a7f4e2b913
Revises: m2c8t4h6r1v3
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = 'c0a7f4e2b913'
down_revision: Union[str, None] = 'm2c8t4h6r1v3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'coach_avatar_set',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('set_uuid', sa.String(), nullable=False),
        sa.Column('name', sa.String(length=120), nullable=False),
        sa.Column('images', sa.JSON(), nullable=False, server_default='{}'),
        sa.Column('active', sa.Boolean(), nullable=False, server_default='false'),
        sa.Column('created_by_user_id', sa.Integer(), sa.ForeignKey('user.id', ondelete='SET NULL'), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
    )
    op.create_index('ix_coach_avatar_set_set_uuid', 'coach_avatar_set', ['set_uuid'], unique=True)
    op.add_column('hubconversationmessage', sa.Column('emote', sa.String(length=16), nullable=True))


def downgrade() -> None:
    op.drop_column('hubconversationmessage', 'emote')
    op.drop_index('ix_coach_avatar_set_set_uuid', table_name='coach_avatar_set')
    op.drop_table('coach_avatar_set')
