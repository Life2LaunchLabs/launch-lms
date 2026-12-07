import { describe, expect, test } from 'bun:test'
import { changeTouches, collapseChanges } from '../changeOverlap'

const item = (runUuid: string, local_id: string, step_uuid: string, change: Record<string, unknown>) => ({ runUuid, change: { local_id, step_uuid, remove: false, ...change } })
const byStep = (entry: { change: { step_uuid: string } }) => entry.change.step_uuid

describe('DEV-326 one suggestion per thing on a row', () => {
  test('two renames of one step show as one, the newest, carrying the other', () => {
    const shown = collapseChanges([
      item('r1', 'a', 's1', { title: 'Compare three insurance quotes' }),
      item('r1', 'b', 's1', { title: 'Compare three insurance quotes for my car' }),
    ], byStep)
    expect(shown.map((entry) => entry.change.local_id)).toEqual(['b'])
    expect(shown[0].hides).toEqual([{ runUuid: 'r1', localId: 'a' }])
  })

  test('changes to different things, or to different steps, all show', () => {
    const shown = collapseChanges([
      item('r1', 'a', 's1', { title: 'Look up insurance prices' }),
      item('r1', 'b', 's1', { description: 'Ask a parent which company they use' }),
      item('r2', 'c', 's2', { title: 'Look up insurance prices' }),
    ], byStep)
    expect(shown.map((entry) => entry.change.local_id)).toEqual(['a', 'b', 'c'])
    expect(shown.every((entry) => entry.hides.length === 0)).toBe(true)
  })

  test('removing a step overlaps every other change to it, across sessions', () => {
    const shown = collapseChanges([item('r1', 'a', 's1', { description: 'Notes' }), item('r2', 'b', 's1', { remove: true })], byStep)
    expect(shown.map((entry) => entry.change.local_id)).toEqual(['b'])
    expect(shown[0].hides).toEqual([{ runUuid: 'r1', localId: 'a' }])
    expect(changeTouches({ local_id: 'x', title: 'New name' })).toEqual(new Set(['title']))
  })
})
