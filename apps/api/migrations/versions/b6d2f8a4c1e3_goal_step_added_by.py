"""Who added a step to a live goal (DEV-294, PN-20)

Revision ID: b6d2f8a4c1e3
Revises: e7b3c9d1a5f2
Create Date: 2026-12-04
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = 'b6d2f8a4c1e3'
down_revision: Union[str, None] = 'e7b3c9d1a5f2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('goal_step', sa.Column('added_by_user_id', sa.Integer(), sa.ForeignKey('user.id', ondelete='SET NULL'), nullable=True))


def downgrade() -> None:
    op.drop_column('goal_step', 'added_by_user_id')
