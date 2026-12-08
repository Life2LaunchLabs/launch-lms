import { describe, expect, test } from 'bun:test'
import { inRow, pickedNext, planningAreas, plannedCount } from '@components/Goals/phases/planning/areas'
import type { Phase } from '@services/life/life'

const phase = (extra: Partial<Phase> = {}) => ({ id: 'p1', title: 'Junior year', kind: 'school', months: 10, lines: [], ...extra }) as Phase
const set = { undated: false, place: 'portland', living: 'family', household: {}, activities: [{ kind: 'learning' as const, level: 'high' }] }
const none = { next: { options: 0 }, resources: { fresh: 0, saved: 0 }, money: null }
const area = (list: ReturnType<typeof planningAreas>, key: string) => list.find((item) => item.area === key)!

describe('phase planning cards (PL-10)', () => {
  test('PH-11 the four areas each show how much is planned until they are', () => {
    const areas = planningAreas({ phase: phase({ undated: false, place: 'portland' }), ...none })
    expect(areas.map((item) => item.area)).toEqual(['details', 'budget', 'next', 'resources'])
    expect(area(areas, 'details').progress).toEqual({ done: 2, total: 4 })
    expect(area(areas, 'budget').progress).toEqual({ done: 0, total: 3 })
    // D-29: the Threshold card counts its five sections, Communication open from the start (TR-03).
    expect(area(areas, 'next').progress).toEqual({ done: 1, total: 5 })
    expect(area(planningAreas({ ...none, phase: phase(), next: { options: 2, open: 3 } }), 'next').progress).toEqual({ done: 3, total: 5 })
    expect(plannedCount(areas)).toEqual({ done: 0, total: 3 })
  })

  test('PH-12 TR-11 a planned budget shows what is left each month, and the option chosen in the threshold its name', () => {
    const areas = planningAreas({ phase: phase({ lines: [{} as never] }), money: { inn: 1210, out: 900 }, next: { options: 2, picked: 'College' }, resources: { fresh: 0, saved: 0 } })
    expect(area(areas, 'budget').line).toBe('+$310/mo')
    expect(area(areas, 'budget').progress).toBe(undefined as never)
    expect(area(areas, 'next').line).toBe('College')
    expect(planningAreas({ phase: phase({ lines: [{} as never] }), money: { inn: 1210, out: 0 }, ...{ next: none.next, resources: none.resources } }).find((item) => item.area === 'budget')!.progress).toEqual({ done: 2, total: 3 })
  })

  test('PH-12 Details leaves the row once every detail is set, and stays among all the areas', () => {
    const areas = planningAreas({ phase: phase(set), ...none })
    expect(area(areas, 'details').planned).toBe(true)
    expect(inRow(areas).map((item) => item.area)).toEqual(['budget', 'next', 'resources'])
    expect(inRow(planningAreas({ phase: phase(), ...none })).map((item) => item.area)).toContain('details')
  })

  test('PH-13 Resources never shows progress: new picks, else how many are saved', () => {
    const resources = (fresh: number, saved: number) => area(planningAreas({ phase: phase(), money: null, next: none.next, resources: { fresh, saved } }), 'resources')
    expect(resources(3, 6).line).toBe('3 new')
    expect(resources(0, 6).line).toBe('6 saved')
    expect(resources(3, 0).progress).toBe(undefined as never)
  })

  test('PH-17 TR-19 the next phase is picked when only one option follows, a skip not counting', () => {
    expect(pickedNext([phase({ id: 'a', title: 'College' })])?.title).toBe('College')
    expect(pickedNext([phase({ id: 'a', title: 'College' }), phase({ id: 'b', title: 'Skip', pass: true })])?.title).toBe('College')
    expect(pickedNext([phase({ id: 'a', title: 'College' }), phase({ id: 'b', title: 'Work', idea: true })])).toBe(null)
  })
})
