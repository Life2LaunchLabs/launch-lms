import { describe, expect, test } from 'bun:test'
import { fromResidence, residenceLabel, residenceOf, shareOf } from '@components/Goals/phases/residence'
import { shareSettings, suggestLines } from '@components/LifePlan/prefill'
import type { Phase } from '@services/life/life'

const phase = (extra: Partial<Phase> = {}) => ({ id: 'p1', title: 'College', kind: 'school', months: 12, lines: [], ...extra }) as Phase

describe('where you live (DEV-346)', () => {
  test('no one else at home is living on my own, providing for just me', () => {
    expect(fromResidence({ home: { kind: 'place', bedrooms: 1 }, people: [], pays: null })).toEqual({ living: 'own', household: {} })
  })
  test('a dorm is a dorm whoever else is there', () => {
    expect(fromResidence({ home: { kind: 'dorm' }, people: [{ who: 'roommate' }], pays: 'split' }).living).toBe('dorm')
  })
  test('splitting with roommates divides the rent among the grown-ups, kids not counted', () => {
    const r = { home: { kind: 'place' as const, bedrooms: 3 }, people: [{ who: 'roommate' as const }, { who: 'roommate' as const }, { who: 'kid' as const, age: 3 }], pays: 'split' as const }
    expect(fromResidence(r)).toEqual({ living: 'roommates', household: { kids: [3] } })
    expect(shareOf(r)).toBe(3)
  })
  test('a guardian paying the bills is living with family, and the learner provides only for themselves', () => {
    expect(fromResidence({ home: null, people: [{ who: 'parent' }, { who: 'family' }], pays: 'others' })).toEqual({ living: 'family', household: {} })
  })
  test('paying for everyone provides for the partner, kids and other grown-ups at home', () => {
    expect(fromResidence({ home: null, people: [{ who: 'partner' }, { who: 'parent' }, { who: 'kid', age: 8 }], pays: 'me' })).toEqual({ living: 'own', household: { partner: true, kids: [8], others: 1 } })
  })
  test('the home picked sets the rent line bedrooms', () => {
    expect(shareSettings('roommates', 2, null, { kind: 'place', bedrooms: 0 })).toEqual({ share: 2, bedrooms: 0 })
    const p = phase({ home: { kind: 'place', bedrooms: 2 }, people: [{ who: 'roommate' }], pays: 'split', living: 'roommates' })
    expect(suggestLines(p).find((l) => l.item === 'rent')?.settings).toEqual({ share: 2, bedrooms: 2 })
  })
  test('an older living pick opens in the editor as people at home', () => {
    expect(residenceOf(phase({ living: 'family', household: { kids: [2] } }))).toEqual({ home: null, people: [{ who: 'parent' }, { who: 'kid', age: 2 }], pays: 'others' })
    expect(residenceLabel(phase({ home: { kind: 'place', bedrooms: 2 }, people: [{ who: 'roommate' }], pays: 'split' }))).toBe('2 bedrooms · with a roommate, splitting the bills')
  })
})
