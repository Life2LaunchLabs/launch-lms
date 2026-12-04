import { describe, expect, test } from 'bun:test'
import { guessStepIcon, stepIcon, STEP_ICONS } from '@components/Goals/steps/stepIcons'
import { completesFromPath } from '@components/Goals/path/QuickDone'
import { ownStepInput } from '@components/Goals/edit/OwnStepSheet'
import { stepBlocker } from '@components/Goals/steps/step'
import type { Step, StepPart } from '@services/goals/types'

function ownStep(parts: StepPart[], fields: Partial<Step> = {}): Step {
  return { type: 'step', title: 'Call the gallery', status: 'not_started', state: 'open', completed_by: 'learner', review_required: false, config: { parts }, entries: [], ...fields } as unknown as Step
}

const photo: StepPart = { key: 'pic', kind: 'photo', label: 'Photos of the painting', required: true }
const story: StepPart = { key: 'story', kind: 'text', label: "What's the story behind it?", required: false }

describe('PN-21 a new step gets an icon chosen from its title, which the learner can change', () => {
  test('the title picks the icon', () => {
    expect(guessStepIcon('Call the gallery about hours')).toBe('phone')
    expect(guessStepIcon('Ask Ms. Park which pieces stand out')).toBe('chat')
    expect(guessStepIcon('Volunteer a shift at the art center')).toBe('briefcase')
    expect(guessStepIcon('Look through my sketchbooks')).toBe('search')
    expect(guessStepIcon('Something else entirely')).toBe('sparkles')
  })

  test('a new step is saved with the guessed icon, and one the learner picked wins', () => {
    expect(ownStepInput('Call the gallery', null, '', [], '').config.icon).toBe('phone')
    expect(ownStepInput('Call the gallery', 'heart', '', [], '').config.icon).toBe('heart')
  })

  test('the path shows the icon the step carries', () => {
    const heart = STEP_ICONS.find((item) => item.key === 'heart')!.icon
    const fallback = () => null
    expect(stepIcon({ type: 'step', config: { icon: 'heart', parts: [] } } as never, fallback)).toBe(heart)
    expect(stepIcon({ type: 'step', config: { parts: [] } } as never, fallback)).toBe(fallback)
  })
})

describe('PN-22 a new step asks for nothing until the learner adds parts', () => {
  test('with no parts added it is sent with none', () => {
    expect(ownStepInput('Call the gallery', null, '', [], '').config.parts).toEqual([])
  })

  test('a due date is kept only while the step has a due date part', () => {
    expect(ownStepInput('Go', null, '', [], '2027-01-15').due_date).toBe(null)
    expect(ownStepInput('Go', null, '', [{ key: 'd', kind: 'date', label: '' }], '2027-01-15').due_date).toBe('2027-01-15')
  })
})

describe('PN-11 a step that asks for nothing is completed straight from the path', () => {
  test('only the learner working it, only while it is open, and only when it asks for nothing', () => {
    expect(completesFromPath(ownStep([]), true)).toBe(true)
    expect(completesFromPath(ownStep([{ key: 'd', kind: 'date', label: '' }]), true)).toBe(true)
    expect(completesFromPath(ownStep([]), false)).toBe(false)
    expect(completesFromPath(ownStep([photo]), true)).toBe(false)
    expect(completesFromPath(ownStep([], { state: 'done', status: 'completed' } as Partial<Step>), true)).toBe(false)
    expect(completesFromPath(ownStep([], { state: 'locked' } as Partial<Step>), true)).toBe(false)
    expect(completesFromPath(ownStep([], { review_required: true }), true)).toBe(false)
  })
})

describe('PN-13 each part is required or optional, and Complete waits only on the required ones', () => {
  test('an optional part left empty does not hold it back', () => {
    expect(stepBlocker({ parts: [photo, story] }, {}, {}, [])).toBe('Add photos of the painting first')
    const saved = [{ entry_uuid: 'e', kind: 'file', slot: 'pic', title: 'pic.jpg' }] as never
    expect(stepBlocker({ parts: [photo, story] }, {}, {}, saved)).toBe(null)
  })
})
