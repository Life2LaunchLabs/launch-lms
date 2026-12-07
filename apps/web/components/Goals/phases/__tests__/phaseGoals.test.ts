import { describe, expect, test } from 'bun:test'
import { dayName, stepReason } from '@components/Goals/phases/PhaseGoals'
import type { PhaseGoalStep } from '@services/goals/home'

const today = new Date(2026, 11, 2, 9) // Wednesday, Dec 2
const step = (reason: PhaseGoalStep['reason'], due_date: string | null = null, note = ''): PhaseGoalStep => ({ step_uuid: 's', type: 'step', title: 'Log practice hours', reason, due_date, note })

describe('PH-06 each step says in one line why it is on the phase page', () => {
  test('sent back keeps the reason', () => {
    expect(stepReason(step('sent_back', null, 'the photo was blurry'), today)).toBe('Sent back · the photo was blurry')
    expect(stepReason(step('sent_back'), today)).toBe('Sent back')
  })

  test('overdue says when it was due, due says when, and the rest is up next', () => {
    expect(stepReason(step('overdue', '2026-12-01'), today)).toBe(`Overdue · was due ${dayName('2026-12-01', today)}`)
    expect(stepReason(step('due', '2026-12-04'), today)).toBe(`Due ${dayName('2026-12-04', today)}`)
    expect(stepReason(step('next'), today)).toBe('Up next')
  })

  test('a day in the coming week is a weekday, a later one carries its date', () => {
    expect(dayName('2026-12-04', today)).toBe(new Date(2026, 11, 4, 12).toLocaleDateString(undefined, { weekday: 'short' }))
    expect(dayName('2027-02-12', today)).toContain('12')
  })

  test('dev331 today, tomorrow and yesterday read as words, so a step due today says Due today', () => {
    expect(dayName('2026-12-02', today)).toBe('today')
    expect(dayName('2026-12-03', today)).toBe('tomorrow')
    expect(stepReason(step('due', '2026-12-02'), today)).toBe('Due today')
    expect(stepReason(step('overdue', '2026-12-01'), today)).toBe('Overdue · was due yesterday')
  })
})
