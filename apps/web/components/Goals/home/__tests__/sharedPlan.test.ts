import { describe, expect, test } from 'bun:test'
import { initials, planSize, sharedByLine, takesLabel } from '@components/Goals/home/sharedPlan'

describe('PN-07 a shared plan is read in full, with who shared it, before accepting', () => {
  test('the note says who shared it and that nothing is added until they say so', () => {
    expect(sharedByLine({ shared_by: { name: 'Ms. Park' }, organization: null })).toBe('Ms. Park shared this plan with you. Read it first; nothing is added until you say so.')
    expect(sharedByLine({ shared_by: null, organization: { id: 1, name: 'Lincoln High', slug: 'lincoln' } })).toContain('Lincoln High shared this plan')
    expect(initials('Ms. Park')).toBe('MP')
  })

  test('the plan size counts stages and steps', () => {
    const stage = (title: string) => ({ stage_uuid: title, title, steps: [] })
    expect(planSize({ stages: [stage('Choose'), stage('Polish'), stage('Assemble')], step_count: 11 })).toBe('3 stages · 11 steps')
    expect(planSize({ stages: [stage('')], step_count: 1 })).toBe('1 step')
  })

  test('each step says what finishing it takes, and nothing for a step you just do', () => {
    expect(takesLabel({ takes: [{ kind: 'file', label: 'Pieces' }] })).toBe('Files')
    expect(takesLabel({ takes: [{ kind: 'photo', label: '' }, { kind: 'text', label: '' }] })).toBe('Photos · Written answer')
    expect(takesLabel({ takes: [{ kind: 'check', label: 'Done' }] })).toBe('')
  })
})
