import { describe, expect, test } from 'bun:test'
import type { Phase } from '@services/life/life'
import type { Threshold } from '@services/life/thresholds'
import { allGoalsDone, changesText, goalIdeas, ordinal, pickableGoals, timeToGo, unlockLine } from '../thresholdModel'

const phase = (p: Partial<Phase>): Phase => ({ id: 'x', title: 'X', kind: 'other', months: 12, lines: [], ...p })
const senior = phase({ id: 'senior', title: 'Senior year', living: 'family', place: 'city:OR:portland', activities: [{ kind: 'learning', level: 'hs', school: 'Lincoln High' }] })

describe('TR-10 what changes in an option, in words', () => {
  test('moving out to start work reads as words, never a count', () => {
    const job = phase({ living: 'roommates', activities: [{ kind: 'working', career_title: 'Electricians' }] })
    expect(changesText(senior, job)).toBe('Move out, start earning, no school')
  })
  test('an option much like now says so', () => {
    expect(changesText(senior, phase({ living: 'family', place: 'city:OR:portland', activities: senior.activities }))).toBe('Much like now')
  })
})

describe('TR-13 goals suggested from what changes in the choice', () => {
  test('moving out suggests saving for a deposit, and a job suggests applying', () => {
    const ideas = goalIdeas(senior, phase({ living: 'own', activities: [{ kind: 'working', career_title: 'Electricians' }] }))
    expect(ideas[0]).toBe('Save for a deposit and first month')
    expect(ideas).toContain('Find openings for electricians and apply')
    expect(ideas.length <= 4).toBe(true)
  })
})

describe('TR-03 the unlock line says what the learner finished', () => {
  const t = { check_ins: [{}, {}, {}], questions: [{ answer: 'a' }, { answer: '' }, { answer: 'b' }, { answer: 'c' }], options: [{ set_aside: null }, { set_aside: 'no' }, { set_aside: null }] } as unknown as Threshold
  test('one line per section', () => {
    expect(unlockLine('analysis', t)).toBe('You’ve checked in 3 times. Ready to dig in?')
    expect(unlockLine('synthesis', t)).toBe('3 questions answered. They’ll help sort your options.')
    expect(unlockLine('valuing', t)).toBe('2 options ready. Time to weigh them up.')
    expect(unlockLine('execution', t, 'Electrician apprentice')).toBe('You chose Electrician apprentice. Let’s get you ready.')
  })
})

describe('TR-02 how long until the change', () => {
  test('months to go, this month, and already here', () => {
    const today = new Date(2026, 11, 8)
    expect(timeToGo('2027-06', today)).toBe('6 months to go')
    expect(timeToGo('2026-12', today)).toBe('This month')
    expect(timeToGo('2026-10', today)).toBe('It’s already here')
  })
})

describe('TR-14 the celebration comes only when every threshold goal is done', () => {
  test('all done, some open, none', () => {
    expect(allGoalsDone([{ done: 3, total: 3 }, { done: 5, total: 5 }])).toBe(true)
    expect(allGoalsDone([{ done: 3, total: 3 }, { done: 1, total: 5 }])).toBe(false)
    expect(allGoalsDone([])).toBe(false)
  })
})

test('ordinals for ranks', () => {
  expect([1, 2, 3, 4, 11, 22].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '22nd'])
})

describe('TR-12 Add a goal offers every goal the phase page shows', () => {
  const doc: any = { version: 1, start: '2026-09', phases: [
    { id: 'senior', title: 'Senior year', months: 12, goals: ['g_filed'] },
    { id: 'after', title: 'Trade program', months: 12, goals: ['g_later'] },
  ] }
  const now = new Date(2026, 11, 14)
  const g = (goal_uuid: string, extra: Record<string, unknown> = {}) => ({ goal_uuid, title: goal_uuid, status: 'active', is_subject: true, ...extra }) as any
  test('a goal in no phase follows the phase the learner is in and can be picked', () => {
    const goals = [g('g_fafsa'), g('g_filed'), g('g_later'), g('g_done', { status: 'finished' }), g('g_in'), g('g_group', { target_kind: 'group' }), g('g_unnamed', { unnamed: true })]
    expect(pickableGoals(doc, 'senior', goals, new Set(['g_in']), now).map((x) => x.goal_uuid)).toEqual(['g_fafsa', 'g_filed'])
    // A goal in no phase belongs to the current phase only, not a later one.
    expect(pickableGoals(doc, 'after', goals, new Set(), now).map((x) => x.goal_uuid)).toEqual(['g_later'])
  })
})
