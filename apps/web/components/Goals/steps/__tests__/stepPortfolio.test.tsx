import { ownStepInput } from '@components/Goals/edit/OwnStepSheet'
import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { AskTitle, appendedNote, askLine, outcomeOf, sentHref, sentLine } from '@components/Goals/steps/StepPortfolio'
import type { Step } from '@services/goals/types'

const step = (config: Record<string, unknown>, submission: Record<string, unknown> = {}) => ({ type: 'step', config: { parts: [], ...config }, submission } as unknown as Step)

describe('PN-30 a step can name what it goes into when it is done', () => {
  test('a project or an experience, and nothing else asks', () => {
    expect(outcomeOf(step({ outcome: { kind: 'project' } }))).toBe('project')
    expect(outcomeOf(step({ outcome: { kind: 'experience' } }))).toBe('experience')
    expect(outcomeOf(step({}))).toBe(null)
  })
})

describe('PN-33 adding to an existing one appends the written answer under the step title and date', () => {
  test('the note it adds', () => {
    expect(appendedNote('Frame it for the show', 'Picked a plain oak frame.', new Date(2027, 2, 3))).toBe('Frame it for the show · Mar 3\nPicked a plain oak frame.')
    expect(appendedNote('Frame it for the show', '  ')).toBe('')
  })
})

describe('PN-34 the step then shows where it went, with a way to view it', () => {
  test('the line and the link', () => {
    const sent = { kind: 'project', item_uuid: 'prj_1', title: 'River trail', target: 'new', at: '' }
    expect(sentLine(step({ outcome: { kind: 'project' } }, { sent }))).toBe('In your portfolio · River trail')
    expect(sentLine(step({ outcome: { kind: 'project' } }))).toBe(null)
    expect(sentHref(sent as never)).toBe('/portfolio/projects/prj_1')
    expect(sentHref({ ...sent, kind: 'experience', item_uuid: 'tml_1' } as never)).toBe('/portfolio/timeline/tml_1')
  })
})

describe('PN-30 a learner\'s own step can name what it goes into when done', () => {
  test('the own-step sheet saves the outcome, keeps the one it had, and can drop it', () => {
    expect(ownStepInput('Paint it', null, '', [], '', undefined, 'project').config.outcome).toEqual({ kind: 'project' })
    expect(ownStepInput('Paint it', null, '', [], '', { parts: [], outcome: { kind: 'experience' } }).config.outcome).toEqual({ kind: 'experience' })
    expect(ownStepInput('Paint it', null, '', [], '', { parts: [], outcome: { kind: 'experience' } }, null).config.outcome).toBe(null)
    expect(ownStepInput('Paint it', null, '', [], '').config.outcome).toBe(null)
  })
})

describe('DEV-333 handing in a step that waits for review does not say Step done', () => {
  test('the question says who will review it; a step with no review still says Step done', () => {
    const waiting = { ...step({ outcome: { kind: 'project' } }), status: 'submitted', state: 'waiting', reviewer: { name: 'Ms. Alvarez' } } as Step
    expect(askLine(waiting)).toBe('Ms. Alvarez will review it. Put it in your portfolio?')
    expect(askLine({ ...waiting, reviewer: null } as Step)).toBe('It’s waiting for review. Put it in your portfolio?')
    expect(renderToStaticMarkup(<AskTitle step={waiting} />)).toContain('Handed in')
    const done = { ...step({ outcome: { kind: 'project' } }), status: 'completed', state: 'done' } as Step
    expect(askLine(done)).toBe('Put it in your portfolio?')
    expect(renderToStaticMarkup(<AskTitle step={done} />)).toContain('Step done!')
  })
})
