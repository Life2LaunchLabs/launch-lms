import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import HubGoalDraftCard, { addLabel, stageCount } from '@components/Hub/conversation/HubGoalDraftCard'
import type { HubGoalDraft } from '@services/hub/goalDrafts'

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const step = (title: string) => ({ title, description: '', asks: 'nothing' as const })
const draft = (extra: Partial<HubGoalDraft> = {}): HubGoalDraft => ({
  draft_uuid: 'hub_goal_draft_1', kind: 'draft', status: 'open', title: 'Save $2,000 for a car', phase: 'High school',
  stages: [
    { title: 'Know the number', steps: [step('Price three cars'), step('Add up insurance'), step('Set a target')] },
    { title: 'Earn it', steps: [step('Ask about shifts'), step('Babysit'), step('Track it'), step('Save it')] },
  ],
  ...extra,
})
const card = (value: HubGoalDraft, current = true) => renderToStaticMarkup(
  <HubGoalDraftCard draft={value} orgId={1} accessToken="token" current={current} onSay={() => {}} />,
)

describe('CO-5 Goal with Coach', () => {
  test('CH-62 the draft shows the goal name, each stage and how many steps it has, with the steps one tap away', () => {
    const html = card(draft())
    expect(text(html)).toContain('New goal · draft')
    expect(text(html)).toContain('Save $2,000 for a car')
    expect(text(html)).toContain('1 · Know the number 3 steps')
    expect(text(html)).toContain('2 · Earn it 4 steps')
    expect(html).toContain('aria-expanded="false"')
    expect(text(html)).toContain('Show me the steps')
  })

  test('CH-62 nothing is made until the learner adds it, and Not now drops the draft', () => {
    expect(text(card(draft()))).toContain('Add to High school Not now')
    expect(text(card(draft({ status: 'dropped' })))).toBe('Not now. “Save $2,000 for a car” wasn’t made.')
    // An older draft in the chat can no longer be added.
    expect(text(card(draft(), false))).toBe('An earlier draft of “Save $2,000 for a car”.')
  })

  test('CH-63 the goal goes in the current phase as the learner’s own goal, which they can change after', () => {
    expect(addLabel(draft())).toBe('Add to High school')
    expect(addLabel(draft({ phase: null }))).toBe('Add as my goal')
    expect(text(card(draft()))).toContain('Goes in High school as your own goal. You can change any step after.')
    const added = text(card(draft({ status: 'added', goal_uuid: 'goal_1' })))
    expect(added).toContain('Your goal · added')
    expect(added).toContain('It’s your own goal now. You can change any of it.')
    expect(added.includes('Not now')).toBe(false)
  })

  test('CH-64 a changed draft marks what changed and offers Undo that change', () => {
    const changed = draft({ changed: true, can_undo: true, change_note: 'the date, and one new step in stage 2', stages: [
      { title: 'Know the number', steps: [step('a')], changed: false, new_steps: 0 },
      { title: 'Earn it', steps: [step('a'), step('b'), step('c'), step('d'), step('e')], changed: true, new_steps: 1 },
    ] })
    const html = text(card(changed))
    expect(html).toContain('New goal · draft, changed')
    expect(html).toContain('2 · Earn it 5 steps · 1 new')
    expect(html).toContain('Changed: the date, and one new step in stage 2.')
    expect(html).toContain('Undo that change')
    expect(html).toContain('Change something else')
    expect(stageCount({ title: 'New', steps: [step('a')], new_stage: true })).toBe('1 step · new')
  })
})
