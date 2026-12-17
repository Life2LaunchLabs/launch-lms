"""Coach agents (CO-9, DEV-372): today's Coach becomes one live agent; releases become its versions.

Revision ID: d8f2b6c4a9e1
Revises: c4e9a1f7b2d6
Create Date: 2026-12-17

The move: the policy's abilities, models, routines and matching, and the face that is on, become the live agent's
working copy; every playbook and release belongs to it; the live release is its current version. The chat routines
(learner message, planning) become playbooks that run at the same moment (R8), with the uuids
agent_store.normalized gives old versions, so learners see no change and the agent shows no unsaved changes (R2).
Counts are logged first, the dry run.
"""

import json
import logging
from datetime import datetime
from uuid import uuid4

import sqlalchemy as sa
from alembic import op

revision = 'd8f2b6c4a9e1'
down_revision = 'c4e9a1f7b2d6'
branch_labels = None
depends_on = None

logger = logging.getLogger("alembic.runtime.migration")
CHAT_MOMENTS = {"learner_message": "Every chat reply", "planning_session": "Planning a goal with the learner"}


def _json(value, default):
    if value is None:
        return default
    return json.loads(value) if isinstance(value, str) else value


def upgrade() -> None:
    op.create_table(
        'coach_agent',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('agent_uuid', sa.String(), nullable=False),
        sa.Column('name', sa.String(120), nullable=False),
        sa.Column('live', sa.Boolean(), nullable=False, server_default='false'),
        sa.Column('copied_from', sa.String(160), nullable=False, server_default=''),
        sa.Column('settings', sa.JSON(), nullable=False, server_default='{}'),
        sa.Column('current_version_id', sa.Integer(), sa.ForeignKey('coach_release.id', ondelete='SET NULL'), nullable=True),
        sa.Column('created_by_user_id', sa.Integer(), sa.ForeignKey('user.id', ondelete='SET NULL'), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
    )
    op.create_index('ix_coach_agent_agent_uuid', 'coach_agent', ['agent_uuid'], unique=True)
    op.add_column('coach_playbook', sa.Column('agent_id', sa.Integer(), sa.ForeignKey('coach_agent.id', ondelete='CASCADE'), nullable=True))
    op.add_column('coach_playbook', sa.Column('moment', sa.String(40), nullable=True))
    op.create_index('ix_coach_playbook_agent_id', 'coach_playbook', ['agent_id'])
    op.add_column('coach_release', sa.Column('agent_id', sa.Integer(), sa.ForeignKey('coach_agent.id', ondelete='CASCADE', name='coach_release_agent_id_fkey'), nullable=True))
    op.create_index('ix_coach_release_agent_id', 'coach_release', ['agent_id'])
    op.drop_constraint('coach_release_number_key', 'coach_release', type_='unique')
    op.create_unique_constraint('uq_coach_release_agent_number', 'coach_release', ['agent_id', 'number'])

    bind = op.get_bind()
    policy = bind.execute(sa.text('SELECT abilities, tiers, routines, matching, live_release_id FROM coach_policy WHERE id = 1')).mappings().first()
    counts = {name: bind.execute(sa.text(f'SELECT count(*) FROM {name}')).scalar() for name in ('coach_playbook', 'coach_release')}
    logger.info("coach agents: moving %s playbooks and %s releases into one live agent (policy row: %s)", counts['coach_playbook'], counts['coach_release'], policy is not None)
    if policy is None:
        return  # a new platform: seed_defaults makes the live agent

    routines = _json(policy['routines'], {})
    moved = []
    for moment, title in CHAT_MOMENTS.items():
        item = routines.get(moment) or {}
        text = (item.get('instructions') or '').strip()
        if text:
            moved.append((moment, title, text))
        if moment in routines:
            routines[moment] = {**item, 'instructions': ''}
    face = bind.execute(sa.text('SELECT set_uuid FROM coach_avatar_set WHERE active = true ORDER BY id LIMIT 1')).scalar()
    settings = {'abilities': _json(policy['abilities'], {}), 'tiers': _json(policy['tiers'], {}), 'routines': routines,
                'matching': _json(policy['matching'], {}) or None, 'face': face}
    now = datetime.utcnow()
    agent_id = bind.execute(
        sa.text('INSERT INTO coach_agent (agent_uuid, name, live, copied_from, settings, current_version_id, created_at, updated_at) '
                'VALUES (:uuid, :name, true, \'\', CAST(:settings AS JSON), :version, :now, :now) RETURNING id'),
        {'uuid': f'coach_agent_{uuid4().hex}', 'name': 'Coach', 'settings': json.dumps(settings), 'version': policy['live_release_id'], 'now': now},
    ).scalar()
    bind.execute(sa.text('UPDATE coach_playbook SET agent_id = :id'), {'id': agent_id})
    bind.execute(sa.text('UPDATE coach_release SET agent_id = :id'), {'id': agent_id})
    position = bind.execute(sa.text('SELECT coalesce(max(position), -1) + 1 FROM coach_playbook')).scalar()
    for offset, (moment, title, text) in enumerate(moved):
        bind.execute(
            sa.text('INSERT INTO coach_playbook (playbook_uuid, title, used_when, body, always, enabled, position, agent_id, moment, created_at, updated_at) '
                    'VALUES (:uuid, :title, \'\', :body, false, true, :position, :agent, :moment, :now, :now)'),
            {'uuid': f'coach_playbook_moment_{moment}', 'title': title, 'body': text, 'position': position + offset, 'agent': agent_id, 'moment': moment, 'now': now},
        )
    logger.info("coach agents: live agent %s made; %s chat routines became playbooks", agent_id, len(moved))


def downgrade() -> None:
    bind = op.get_bind()
    agent = bind.execute(sa.text('SELECT id, settings, current_version_id FROM coach_agent WHERE live = true')).mappings().first()
    if agent is not None:
        settings = _json(agent['settings'], {})
        routines = settings.get('routines') or {}
        for row in bind.execute(sa.text('SELECT moment, body FROM coach_playbook WHERE agent_id = :id AND moment IS NOT NULL'), {'id': agent['id']}).mappings():
            routines[row['moment']] = {**(routines.get(row['moment']) or {}), 'instructions': row['body']}
        bind.execute(sa.text('UPDATE coach_policy SET abilities = CAST(:a AS JSON), tiers = CAST(:t AS JSON), routines = CAST(:r AS JSON), live_release_id = :v WHERE id = 1'),
                     {'a': json.dumps(settings.get('abilities') or {}), 't': json.dumps(settings.get('tiers') or {}), 'r': json.dumps(routines), 'v': agent['current_version_id']})
        bind.execute(sa.text('DELETE FROM coach_playbook WHERE agent_id <> :id OR moment IS NOT NULL'), {'id': agent['id']})
        bind.execute(sa.text('DELETE FROM coach_release WHERE agent_id <> :id'), {'id': agent['id']})
    op.drop_constraint('uq_coach_release_agent_number', 'coach_release', type_='unique')
    op.create_unique_constraint('coach_release_number_key', 'coach_release', ['number'])
    op.drop_index('ix_coach_release_agent_id', 'coach_release')
    op.drop_constraint('coach_release_agent_id_fkey', 'coach_release', type_='foreignkey')
    op.drop_column('coach_release', 'agent_id')
    op.drop_index('ix_coach_playbook_agent_id', 'coach_playbook')
    op.drop_column('coach_playbook', 'moment')
    op.drop_column('coach_playbook', 'agent_id')
    op.drop_index('ix_coach_agent_agent_uuid', 'coach_agent')
    op.drop_table('coach_agent')
