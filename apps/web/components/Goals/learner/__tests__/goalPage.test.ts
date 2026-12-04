import { describe, expect, test } from 'bun:test'
import { nextStep } from '../upNext'
import { groupGoals } from '../GoalSwitcher'
import { STRIP_KEYS, swipedJustNow, wheelsSideways } from '../GoalHeader'

const step = (step_uuid: string, extra: Record<string, unknown> = {}) => ({ step_uuid, state: 'open', status: 'not_started', due_date: null, ...extra })
const goalWith = (...steps: any[]): any => ({ stages: [{ stage_uuid: 's1', steps }], unstaged_steps: [] })

describe('PN-02 Up next', () => {
  test('a step sent back comes first', () => {
    expect(nextStep(goalWith(step('a', { due_date: '2026-12-03' }), step('b', { state: 'retry', status: 'changes_requested' })))?.step_uuid).toBe('b')
  })

  test('then the open step due soonest, then the first open step', () => {
    expect(nextStep(goalWith(step('a'), step('b', { due_date: '2026-12-10' }), step('c', { due_date: '2026-12-05' })))?.step_uuid).toBe('c')
    expect(nextStep(goalWith(step('a', { state: 'done', status: 'completed' }), step('b'), step('c')))?.step_uuid).toBe('b')
  })
})

describe('PN-06 the goals switcher', () => {
  const life: any = { version: 1, start: '2026-01', phases: [
    { id: 'p1', title: 'Junior year', months: 12, goals: ['g2'] },
    { id: 'p2', title: 'Senior year', months: 12, goals: ['g1', 'g3'] },
  ] }
  const goal = (goal_uuid: string, is_subject = true): any => ({ goal_uuid, title: goal_uuid, is_subject, progress: { done: 0, total: 1 } })

  test('lists the open goal’s phase first, then the other phases, then goals in no phase of theirs', () => {
    const groups = groupGoals([goal('g1'), goal('g2'), goal('g3'), goal('helping', false)], life, 'g1')
    expect(groups.map((group) => [group.title, group.goals.map((item) => item.goal_uuid)])).toEqual([
      ['Senior year', ['g1', 'g3']], ['Junior year', ['g2']], ['Other goals', ['helping']],
    ])
  })
})

describe('the goal strip opens another goal only when the learner swipes to it', () => {
  test('a scroll the page caused, such as the plan chat sliding in, never switches goals', () => {
    expect(swipedJustNow(0, 5000)).toBe(false)
    expect(swipedJustNow(4000, 5000)).toBe(true)
    expect(swipedJustNow(1000, 5000)).toBe(false)
  })

  test('a tap on the open card (its Chat) or a page scroll over the strip is not a swipe', () => {
    expect(STRIP_KEYS.includes('Enter')).toBe(false)
    expect(STRIP_KEYS.includes(' ')).toBe(false)
    expect(STRIP_KEYS.includes('ArrowRight')).toBe(true)
    expect(wheelsSideways(0, 120)).toBe(false)
    expect(wheelsSideways(80, 10)).toBe(true)
  })
})
