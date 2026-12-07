import { describe, expect, test } from 'bun:test'
import { completeLine, phaseHref, phaseProgress } from '@components/Goals/steps/complete'
import type { Step } from '@services/goals/types'

function phaseStep(reference: Step<'complete'>['reference'], target: 'budget' | 'resources' | 'next_phase' = 'resources'): Step<'complete'> {
  return { type: 'complete', status: 'not_started', config: { kind: 'phase', target, count: 2 }, reference } as unknown as Step<'complete'>
}

describe('PN-75 a finish-elsewhere step on the phase', () => {
  test('goes to the place it is done: the budget, the phase suggestions or the roadmap', () => {
    expect(phaseHref('budget', 'p1')).toBe('/plans/phase/p1/budget')
    expect(phaseHref('resources', 'p1')).toBe('/plans/phase/p1/suggestions')
  })

  test('Add your next phase opens the map at this phase, where the next phase is added, not the current phase page', () => {
    expect(phaseHref('next_phase', 'p1')).toBe('/plans?phase=p1')
  })

  test('shows how many are saved so far (PB-37)', () => {
    expect(phaseProgress(phaseStep({ target: 'resources', phase_id: 'p1', phase_title: 'Senior year', needed: 2, have: 1 }))).toBe('1 of 2 saved to Senior year')
    expect(phaseProgress(phaseStep({ target: 'budget', phase_id: 'p1', phase_title: 'Senior year', needed: 1, have: 0 }, 'budget'))).toBe(null)
  })

  test('without a roadmap it says to start one first', () => {
    expect(phaseProgress(phaseStep({ target: 'budget', phase_id: null, phase_title: '', needed: 1, have: 0 }, 'budget'))).toContain('Start your roadmap first')
  })
})

describe('DEV-331 a phase step says it is done when you do the thing, like its progress line', () => {
  test('saving resources names how many and where', () => {
    expect(completeLine(phaseStep(null))).toBe('Done when you save 2 resources to this phase')
    const one = { ...phaseStep(null), config: { kind: 'phase', target: 'resources', count: 1 } } as unknown as Step<'complete'>
    expect(completeLine(one)).toBe('Done when you save 1 resource to this phase')
  })

  test('the budget and the next phase say what to do, not "finish the budget"', () => {
    expect(completeLine(phaseStep(null, 'budget'))).toBe('Done when you set up this phase’s budget')
    expect(completeLine(phaseStep(null, 'next_phase'))).toBe('Done when you add your next phase to your roadmap')
  })
})
