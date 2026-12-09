"""Launch look (DEV-351): accounts made before it keep their look

Launch becomes the look for new accounts. Every account that exists now gets its look saved under
user.details["look"]: the one picked on its portfolio (the old color looks were already Playful), else Playful,
which is what it wore before. The accent picked on the portfolio comes along.

Revision ID: b7c1d9e3f5a2
Revises: c9d3e7a1f5b2
Create Date: 2026-12-09
"""
import re
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = 'b7c1d9e3f5a2'
down_revision: Union[str, None] = 'c9d3e7a1f5b2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

LOOKS = {'playful', 'professional', 'gallery', 'volt', 'arcade'}
LEGACY_LOOKS = {'pop': None, 'studio': '#111111', 'midnight': '#5b2bd6', 'sunset': '#e8642c'}
HEX = re.compile(r'^#[0-9a-fA-F]{6}$')

users = sa.table('user', sa.column('id', sa.Integer), sa.column('details', sa.JSON))
portfolios = sa.table('portfolio', sa.column('user_id', sa.Integer), sa.column('theme_settings', sa.JSON))


def saved_look(theme_settings) -> dict:
    layout = ((theme_settings or {}).get('layout') or {}) if isinstance(theme_settings, dict) else {}
    look, accent = layout.get('look'), layout.get('accent')
    if look in LEGACY_LOOKS:
        accent = accent or LEGACY_LOOKS[look]
        look = 'playful'
    return {
        'look': look if look in LOOKS else 'playful',
        'accent': accent.lower() if isinstance(accent, str) and HEX.match(accent) else None,
    }


def upgrade() -> None:
    bind = op.get_bind()
    looks = {row.user_id: saved_look(row.theme_settings) for row in bind.execute(sa.select(portfolios.c.user_id, portfolios.c.theme_settings))}
    for row in bind.execute(sa.select(users.c.id, users.c.details)).all():
        details = dict(row.details or {}) if isinstance(row.details, dict) else {}
        if isinstance(details.get('look'), dict):
            continue
        details['look'] = looks.get(row.id) or {'look': 'playful', 'accent': None}
        bind.execute(users.update().where(users.c.id == row.id).values(details=details))


def downgrade() -> None:
    bind = op.get_bind()
    for row in bind.execute(sa.select(users.c.id, users.c.details)).all():
        if isinstance(row.details, dict) and 'look' in row.details:
            details = {key: value for key, value in row.details.items() if key != 'look'}
            bind.execute(users.update().where(users.c.id == row.id).values(details=details))
