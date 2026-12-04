import { describe, expect, test } from 'bun:test'
import { showsTakes, stepTakes } from '@components/Goals/path/stepTakes'
import type { Step } from '@services/goals/types'

const step = (fields: Record<string, unknown>) => ({ step_uuid: 's1', type: 'step', title: 'Upload a photo of your best weld', state: 'open', config: { parts: [] }, ...fields } as unknown as Step)
const labels = (item: Step) => stepTakes(item).map((take) => take.label)

describe('PN-03 every step on the path shows what it is and whether finishing it takes anything', () => {
  test('a step that asks for a photo says so before it is opened, by the part’s name', () => {
    expect(labels(step({ config: { parts: [{ key: 'pic', kind: 'photo', label: 'Your best weld' }] } }))).toEqual(['Your best weld'])
    expect(labels(step({ config: { parts: [{ key: 'pic', kind: 'photo', label: '' }, { key: 'n', kind: 'text', label: '' }] } }))).toEqual(['Photo', 'Note'])
    expect(labels(step({ config: { parts: [{ key: 'f', kind: 'file', label: '', min: 3 }] } }))).toEqual(['3 files'])
  })

  test('a step you just do takes nothing, and optional parts are not asked for', () => {
    expect(labels(step({ config: { parts: [{ key: 'c', kind: 'check', label: 'I emailed my mentor' }] } }))).toEqual([])
    expect(labels(step({ config: { parts: [{ key: 'n', kind: 'text', label: 'Anything else', required: false }] } }))).toEqual([])
  })

  test('an activity says it is an activity, and a step says where it goes and when it is due', () => {
    expect(labels(step({ type: 'activity', config: { activity_uuid: 'a1' } }))).toEqual(['Activity'])
    expect(labels(step({ type: 'activity', config: { activity_uuid: 'a1', coach: true } }))).toEqual(['Coach activity'])
    const due = step({ due_date: '2026-12-12', config: { parts: [{ key: 'n', kind: 'text', label: '' }], outcome: { kind: 'project' } } })
    expect(labels(due).slice(0, 2)).toEqual(['Note', 'Portfolio'])
    expect(labels(due)[2].startsWith('Closes ')).toBe(true)
  })

  test('done steps and steps handed in read as they are, not as what they take', () => {
    for (const state of ['open', 'started', 'locked']) expect(showsTakes(step({ state }))).toBe(true)
    for (const state of ['done', 'waiting', 'retry']) expect(showsTakes(step({ state }))).toBe(false)
  })
})
