import { describe, expect, test } from 'bun:test'
import { addPerson, fromResidence, myShareOf, othersShareOf, residenceLabel, residenceOf, setResidence, shareOf, type Residence } from '@components/Goals/phases/residence'
import { shareSettings, suggestLines } from '@components/LifePlan/prefill'
import { sharePercent } from '@components/LifePlan/model'
import type { Phase } from '@services/life/life'

const phase = (extra: Partial<Phase> = {}) => ({ id: 'p1', title: 'College', kind: 'school', months: 12, lines: [], ...extra }) as Phase
const res = (extra: Partial<Residence> = {}): Residence => ({ home: null, people: [], mePays: true, myShare: null, ...extra })

describe('where you live (DEV-346)', () => {
  test('no one else at home is living on my own, providing for just me', () => {
    expect(fromResidence(res({ home: { kind: 'place', bedrooms: 1 } }))).toEqual({ living: 'own', household: { partner: false, kids: [] } })
  })
  test('a dorm is a dorm whoever else is there', () => {
    expect(fromResidence(res({ home: { kind: 'dorm' }, people: [{ who: 'roommate', pays: true }] })).living).toBe('dorm')
  })
  test('ticked payers split the rent evenly, kids never counted', () => {
    const r = res({ home: { kind: 'place', bedrooms: 3 }, people: [{ who: 'roommate', pays: true }, { who: 'roommate', pays: true }, { who: 'kid', age: 3, pays: false }] })
    expect(fromResidence(r)).toEqual({ living: 'roommates', household: { partner: false, kids: [3] } })
    expect(myShareOf(r)).toBe(33)
    expect(shareOf(r)).toBe(3.03)
  })
  test('the learner sets only their own share, the others split the rest', () => {
    const r = res({ people: [{ who: 'partner', pays: true }], myShare: 60 })
    expect(myShareOf(r)).toBe(60)
    expect(othersShareOf(r)).toBe(40)
    expect(shareOf(r)).toBe(1.67)
  })
  test('a guardian paying the bills is living with family, and the learner provides only for themselves', () => {
    expect(fromResidence(res({ people: [{ who: 'parent', pays: true }, { who: 'family', pays: false }], mePays: false }))).toEqual({ living: 'family', household: {} })
    expect(shareOf(res({ people: [{ who: 'parent', pays: true }], mePays: false }))).toBe(1)
  })
  test('adding a parent hands them the bills; a kid starts unticked', () => {
    const r = addPerson(addPerson(res(), 'parent'), 'kid')
    expect(r.mePays).toBe(false)
    expect(r.people).toEqual([{ who: 'parent', pays: true }, { who: 'kid', age: 5, pays: false }])
  })
  test('paying for everyone provides for the unticked partner, kids and other grown-ups at home', () => {
    const r = res({ people: [{ who: 'partner', pays: false }, { who: 'family', pays: false }, { who: 'kid', age: 8, pays: false }] })
    expect(fromResidence(r)).toEqual({ living: 'own', household: { partner: true, kids: [8], others: 1 } })
  })
  test('the phase keeps the share only when it is not even', () => {
    const p = phase()
    setResidence(p, res({ people: [{ who: 'roommate', pays: true }] }))
    expect([p.pays, p.my_share]).toEqual(['split', null])
    setResidence(p, res({ people: [{ who: 'roommate', pays: true }], myShare: 70 }))
    expect([p.pays, p.my_share]).toEqual(['split', 70])
    expect(residenceOf(p).myShare).toBe(70)
  })
  test('the home picked and the share set the rent line', () => {
    expect(shareSettings('roommates', 2, null, { kind: 'place', bedrooms: 0 })).toEqual({ share: 2, bedrooms: 0 })
    const p = phase({ home: { kind: 'place', bedrooms: 2 }, people: [{ who: 'roommate', pays: true }], pays: 'split', living: 'roommates' })
    expect(suggestLines(p).find((l) => l.item === 'rent')?.settings).toEqual({ share: 2, bedrooms: 2 })
  })
  test('an older living pick opens in the editor as people at home', () => {
    expect(residenceOf(phase({ living: 'family', household: { kids: [2] } }))).toEqual(res({ people: [{ who: 'parent', pays: true }, { who: 'kid', age: 2, pays: false }], mePays: false }))
    expect(residenceLabel(phase({ home: { kind: 'place', bedrooms: 2 }, people: [{ who: 'roommate', pays: true }], pays: 'split' }))).toBe('2 bedrooms · with a roommate, you pay 50%')
    expect(residenceLabel(phase({ people: [{ who: 'parent', pays: true }], pays: 'others' }))).toBe('with a parent or guardian, they cover the bills')
  })

  test('the budget\'s rent and utilities share follows my share when it changes (DEV-347)', () => {
    const home = { kind: 'place', bedrooms: 2 } as const, people = [{ who: 'parent' as const, pays: true }]
    const p = phase({ lines: [
      { id: 'r', cat: 'home', item: 'rent', title: 'Rent', side: 'out', settings: { share: 1.67, bedrooms: 2 }, start: 0 },
      { id: 'u', cat: 'home', item: 'utilities', title: 'Utilities', side: 'out', settings: { share: 1.67 }, start: 0 },
      { id: 'g', cat: 'food', item: 'groceries', title: 'Groceries', side: 'out', settings: { plan: 'moderate' }, start: 0 },
    ] })
    setResidence(p, res({ home, people, myShare: 60 }))
    setResidence(p, res({ home, people, myShare: 70 }))
    expect(p.lines.find((l) => l.item === 'rent')!.settings).toEqual({ share: 1.43, bedrooms: 2 })
    expect(p.lines.find((l) => l.item === 'utilities')!.settings).toEqual({ share: 1.43 })
    expect(p.lines.find((l) => l.item === 'groceries')!.settings).toEqual({ plan: 'moderate' })
    expect(sharePercent(p.lines[0].settings.share)).toBe(70)
  })
  test('rent and utilities made before the share was set catch up to it (DEV-347)', () => {
    const p = phase({ lines: [{ id: 'r', cat: 'home', item: 'rent', title: 'Rent', side: 'out', settings: { share: 2, bedrooms: 2 }, start: 0, own: { unit: 'mo', value: 900 } }] })
    setResidence(p, res({ home: { kind: 'place', bedrooms: 3 }, people: [{ who: 'roommate', pays: true }], myShare: 65 }))
    expect(p.lines[0].settings).toEqual({ share: 1.54, bedrooms: 3 })
    expect(p.lines[0].own).toEqual({ unit: 'mo', value: 900 })
  })
  test('when others cover the bills the rent lines are left for the estimates to take out (DEV-347)', () => {
    const p = phase({ lines: [{ id: 'r', cat: 'home', item: 'rent', title: 'Rent', side: 'out', settings: { share: 2 }, start: 0 }] })
    setResidence(p, res({ people: [{ who: 'parent', pays: true }], mePays: false }))
    expect(p.lines[0].settings).toEqual({ share: 2 })
  })
})
