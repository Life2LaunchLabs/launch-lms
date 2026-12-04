import { describe, expect, test } from 'bun:test'
import { builderStepIcon, builderStepLine } from '@components/Plans/plan/stepLine'
import { stepIconOf } from '@components/Goals/steps/stepIcons'
import { materialsToLookAt } from '@components/Goals/steps/stepPartSettings'

const step = (config: object, extra: object = {}) => ({ type: 'step', title: 'Step', config, completed_by: 'subject', ...extra }) as never

describe('one kind of step in the builder (PL-9)', () => {
  test('PB-03 a step row names what the step asks for, leaving out its due date', () => {
    const parts = [{ key: 'a', kind: 'photo', label: '', min: 3 }, { key: 'b', kind: 'text', label: '' }, { key: 'c', kind: 'check', label: '' }, { key: 'd', kind: 'date', label: '' }]
    expect(builderStepLine(step({ parts }, { due_week: 2 }))).toBe('3 photos · Written answer · Checkbox · due week 2')
    expect(builderStepLine(step({ parts: [{ key: 'a', kind: 'file', label: '' }] }))).toBe('File')
  })

  test('PN-10 a step with no parts is done from the path, and says so', () => {
    expect(builderStepLine(step({}))).toBe('Done from the path')
    expect(builderStepLine(step({}, { completed_by: 'staff' }))).toBe('Nothing to hand in · Done by staff')
  })

  test('PB-08 a step with things to look at counts them', () => {
    expect(builderStepLine(step({ look_at: [{ kind: 'link', url: 'https://example.org', title: 'A' }, { kind: 'link', url: 'https://example.org/b', title: 'B' }] }))).toBe('2 things to look at')
  })

  test('PB-31 a built-in activity says it is built in', () => {
    expect(builderStepLine({ type: 'activity', config: { builtin: 'interest_quiz' } } as never)).toBe('Built-in activity · Interest quiz')
  })

  test('PB-02 a step takes the mark the builder picked, else one from its title', () => {
    expect(builderStepIcon({ type: 'step', title: 'Apply for a job', config: { icon: 'camera' } } as never)).toBe(stepIconOf('camera')!)
    expect(builderStepIcon({ type: 'step', title: 'Write an essay', config: {} } as never)).toBe(stepIconOf('pen')!)
  })

  test('PB-08 things to look at keep only links and library resources, never uploads', () => {
    expect(materialsToLookAt([{ kind: 'link', url: 'https://example.org', title: 'A' }, { kind: 'file', url: '/f.pdf', title: 'F' } as never, { kind: 'resource', resource_uuid: 'resource_1', title: 'R' }]))
      .toEqual([{ kind: 'link', url: 'https://example.org', title: 'A' }, { kind: 'resource', resource_uuid: 'resource_1', title: 'R' }])
  })
})
