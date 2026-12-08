"""A learner's threshold out of a phase (DEV-343, PL-13)

Revision ID: c4e8a2f6b9d1
Revises: b6d2f8a4c1e3
Create Date: 2026-12-08
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = 'c4e8a2f6b9d1'
down_revision: Union[str, None] = 'b6d2f8a4c1e3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'phasethreshold',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('user.id', ondelete='CASCADE'), nullable=False),
        sa.Column('phase_id', sa.String(length=40), nullable=False),
        sa.Column('data', sa.JSON(), nullable=False),
        sa.Column('creation_date', sa.String(), nullable=False, server_default=''),
        sa.Column('update_date', sa.String(), nullable=False, server_default=''),
        sa.UniqueConstraint('user_id', 'phase_id'),
    )
    op.create_index('ix_phasethreshold_user_id', 'phasethreshold', ['user_id'])


def downgrade() -> None:
    op.drop_index('ix_phasethreshold_user_id', table_name='phasethreshold')
    op.drop_table('phasethreshold')
