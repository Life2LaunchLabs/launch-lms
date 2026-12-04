import { describe, expect, test } from 'bun:test'
import { completeBuilderLine, completeTitle, followsChoice, isCounted, planProgress, planTakes, startWords } from '@components/Goals/steps/completeWords'
import { stepTags } from '@components/Plans/plan/stepStaff'

describe('Complete… steps (PL-12)', () => {
  test('PB-33 a title is written from what the step asks for', () => {
    expect(completeTitle({ kind: 'portfolio', part: 'timeline', count: 2 })).toBe('Add 2 experiences to your timeline')
    expect(completeTitle({ kind: 'portfolio', part: 'projects', count: 1 })).toBe('Add 1 project to your portfolio')
    expect(completeTitle({ kind: 'portfolio', part: 'results' })).toBe('Fill in your What I’m like section')
    expect(completeTitle({ kind: 'phase', target: 'resources', count: 3 })).toBe('Save 3 resources to this phase')
    expect(completeTitle({ kind: 'plan', template_uuid: 'x' }, { title: 'CPR and First Aid', badge: true })).toBe('Earn the CPR and First Aid badge')
    expect(completeTitle({ kind: 'plan', template_uuid: 'x' }, { title: 'Workplace Ready', badge: false })).toBe('Finish Workplace Ready first')
  })

  test('PB-39 experiences, projects and saved resources are counted; What I’m like, the budget and the next phase are not', () => {
    expect(isCounted({ kind: 'portfolio', part: 'timeline' })).toBe(true)
    expect(isCounted({ kind: 'portfolio', part: 'projects' })).toBe(true)
    expect(isCounted({ kind: 'portfolio', part: 'results' })).toBe(false)
    expect(isCounted({ kind: 'phase', target: 'resources' })).toBe(true)
    expect(isCounted({ kind: 'phase', target: 'budget' })).toBe(false)
    expect(isCounted({ kind: 'plan', template_uuid: 'x' })).toBe(false)
    expect(completeBuilderLine({ kind: 'portfolio', part: 'timeline', count: 2, only_new: true })).toBe('Portfolio · at least 2 experiences · only new ones')
  })

  test('PB-35 learners see what the other plan takes', () => {
    expect(planTakes({ stages: [{}, {}, {}], weeks: 4 })).toBe('3 stages, about 4 weeks')
    expect(planTakes({ stages: 1, weeks: 0 })).toBe('1 stage')
    expect(startWords('Senior year', true)).toContain('your phase, Senior year, as its own goal')
  })

  test('PB-37 the step shows the other plan’s progress', () => {
    const going = planProgress({ reference: { goal: { goal_uuid: 'g', done: 5, total: 9, stage_index: 2, stage_count: 3, stage_title: 'Hands-on practice' } } })
    expect(going).toEqual({ stage: 'Stage 2 of 3 · Hands-on practice', steps: '5 of 9 steps', fraction: 5 / 9 })
    expect(planProgress({ reference: { goal: null } })).toBe(null)
  })

  test('PB-34 a step whose plan left Discover is marked for builders to check', () => {
    const step = { type: 'complete', title: 'Earn the CPR badge', config: { kind: 'plan', template_uuid: 'cpr' } } as never
    expect(stepTags(step, new Set(['other'])).map((tag) => tag.label)).toEqual(['Check'])
    expect(stepTags(step, new Set(['cpr']))).toEqual([])
    expect(stepTags(step, null)).toEqual([])
  })

  test('PB-33 the title follows a changed target or count until the builder writes their own', () => {
    const before = completeTitle({ kind: 'portfolio', part: 'timeline', count: 1 })
    expect(followsChoice(before, null, before)).toBe(true)
    expect(followsChoice('', null, before)).toBe(true)
    expect(followsChoice('Earn the Resume basics badge', null, 'Earn the Resume basics badge')).toBe(true)
    expect(followsChoice('Add your summer job', null, before)).toBe(false)
  })

  test('the builder line counts in the right number', () => {
    expect(completeBuilderLine({ kind: 'portfolio', part: 'projects', count: 1 })).toBe('Portfolio · at least 1 project')
    expect(completeBuilderLine({ kind: 'portfolio', part: 'timeline', count: 1 })).toBe('Portfolio · at least 1 experience')
  })
})
