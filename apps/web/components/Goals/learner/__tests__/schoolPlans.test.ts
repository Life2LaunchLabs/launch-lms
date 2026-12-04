import { describe, expect, test } from 'bun:test'
import { needsYouLabel, stepsThatNeedYou } from '@components/Goals/learner/NeedsYou'
import { statusLine } from '@components/Goals/path/stepText'
import { stepAccess } from '@components/Goals/learner/GoalStepRow'
import type { Goal, Step } from '@services/goals/types'

const TODAY = new Date(2026, 11, 4, 9)
const step = (title: string, fields: Record<string, unknown> = {}) => ({ step_uuid: title, type: 'step', title, state: 'open', status: 'not_started', config: { parts: [] }, reviewer_note: '', ...fields } as unknown as Step)
const goal = (steps: Step[]) => ({ stages: [{ stage_uuid: 's1', title: 'Explore careers', steps }], unstaged_steps: [] } as unknown as Goal)

describe('PN-50 when steps that need the learner are out of view, the goal says how many', () => {
  test('a step sent back, or still to do and due within 3 days, needs the learner', () => {
    const steps = [
      step('Job shadow reflection', { state: 'retry' }),
      step('Interview skills practice', { due_date: '2026-12-07' }),
      step('Mock interview day', { due_date: '2026-12-12' }),
      step('Informational interview notes', { state: 'waiting', due_date: '2026-12-05' }),
      step('Career clusters intro', { state: 'done', due_date: '2026-12-05' }),
      step('Find a summer opportunity', { state: 'locked', due_date: '2026-12-05' }),
    ]
    expect(stepsThatNeedYou(goal(steps), TODAY).map((item) => item.title)).toEqual(['Job shadow reflection', 'Interview skills practice'])
  })

  test('it says how many', () => {
    expect(needsYouLabel(1)).toBe('1 step needs you')
    expect(needsYouLabel(2)).toBe('2 steps need you')
  })
})

describe('PN-51 a step sent back shows the reviewer’s note on the path', () => {
  test('the note and who sent it back, or that it needs another go', () => {
    expect(statusLine(step('Job shadow reflection', { state: 'retry', reviewer_note: 'Add what surprised you', sent_back_by: { name: 'Ms. Rivera' } }))).toBe('Ms. Rivera: Add what surprised you')
    expect(statusLine(step('Job shadow reflection', { state: 'retry', reviewer_note: 'Add what surprised you' }))).toBe('Add what surprised you')
    expect(statusLine(step('Job shadow reflection', { state: 'retry' }))).toBe('Needs another go')
  })
})

describe('PN-52 a step waiting for review says who is reviewing it', () => {
  test('by name, when the plan has a reviewer', () => {
    expect(statusLine(step('Informational interview notes', { state: 'waiting', reviewer: { name: 'Ms. Rivera' } }))).toBe('Ms. Rivera is reviewing')
    expect(statusLine(step('Informational interview notes', { state: 'waiting' }))).toBe('Waiting on review')
  })
})

describe('PN-53 a learner’s view of a plan from an organization never offers staff actions', () => {
  test('the learner works their steps, and never as staff, even with a staff capability', () => {
    const plan = { subject: { id: 7 }, capabilities: ['view_plan', 'update_progress', 'complete_restricted_objectives'] } as unknown as Goal
    expect(stepAccess(plan, 'learner', 7)).toEqual({ canWork: true, staff: false })
  })
})
