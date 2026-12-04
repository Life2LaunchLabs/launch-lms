import { describe, expect, test } from 'bun:test'
import { afterChoices, staffLine, stepTags, timingLine } from '@components/Plans/plan/stepStaff'

const doc = {
  template: { title: 'Career ready' },
  stages: [
    { key: 's1', title: 'Explore', steps: [{ key: 'a', type: 'step', title: 'Pick three careers' }, { key: 'b', type: 'step', title: 'Meet your counselor' }] },
    { key: 's2', title: 'Build', steps: [{ key: 'c', type: 'step', title: 'Draft your resume' }, { key: 'd', type: 'step', title: 'Ask for a reference' }] },
    { key: 's3', title: 'Apply', steps: [{ key: 'e', type: 'step', title: 'Send it' }] },
  ],
} as never

describe('step staff settings (PL-11)', () => {
  test('PB-10 PB-11 the staff fold says who marks a step done and whether it is reviewed', () => {
    expect(staffLine({ completed_by: 'staff', review_required: false })).toBe('Staff mark it done')
    expect(staffLine({ completed_by: 'learner', review_required: true })).toContain('reviewed before it counts')
    expect(staffLine({ completed_by: 'learner', review_required: false })).not.toContain('reviewed')
  })

  test('PB-15 a step can wait only on steps in its own stage or an earlier one', () => {
    expect(afterChoices(doc, 'c').map((item) => item.id)).toEqual(['a', 'b', 'd'])
    expect(afterChoices(doc, 'a').map((item) => item.id)).toEqual(['b'])
    // A new step goes by the stage it's being added to.
    expect(afterChoices(doc, 'new', 's2').map((item) => item.id)).toEqual(['a', 'b', 'c', 'd'])
  })

  test('PB-15 the timing fold says when a step opens and its due week within the stage', () => {
    const titleOf = (key: string) => ({ a: 'Pick three careers' } as Record<string, string>)[key] || ''
    expect(timingLine({ after: [], due_week: null }, titleOf, 6)).toBe('Opens with the stage')
    expect(timingLine({ after: ['a'], due_week: 2 }, titleOf, 6)).toBe('Opens after Pick three careers · due week 2 of 6')
    expect(timingLine({ after: ['a', 'b'], due_week: 3 }, titleOf, null)).toBe('Opens after 2 steps · due week 3')
  })

  test('PB-20 a closed step shows its staff settings, outcome, requirements and staff guide', () => {
    const tags = (step: object) => stepTags({ type: 'step', title: 'x', config: {}, completed_by: 'learner', ...step } as never).map((tag) => tag.label)
    expect(tags({ completed_by: 'staff' })).toEqual(['Staff marks done'])
    expect(tags({ review_required: true, config: { outcome: { kind: 'project' } }, requirement_node_uuids: ['r1', 'r2'], staff_guide: 'Run it in class' }))
      .toEqual(['Reviewed', 'Portfolio', '2 requirements', 'Staff guide'])
    expect(tags({})).toEqual([])
  })
})
