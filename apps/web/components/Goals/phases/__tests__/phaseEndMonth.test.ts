import { describe, expect, test } from 'bun:test'
import type { LifeDoc } from '@services/life/life'
import { lastMonthOf, normalize, ym } from '../graph'
import { spanText } from '../PhaseTime'
import { phaseTimes } from '../../learner/phases'

const ph = (id: string, title: string, starts: string | null, after: string[] = [], months = 12) => ({ id, title, kind: 'other', months, lines: [], goals: [], starts, after })
const plan = (phases: any[]): LifeDoc => normalize({ version: 1, start: phases[0].starts, debts: [], savings: [], assets: [], events: [], phases } as any)

describe('DEV-365 one end month for a phase', () => {
  test('a phase from Sep 2026 for 10 months ends Jun 2027 in the header, the tray and the Details tile', () => {
    const doc = plan([ph('sr', 'Senior year', '2026-09', [], 10)])
    const p = doc.phases[0]
    expect(ym(lastMonthOf(doc, p))).toBe('2027-06')
    expect(spanText(doc, p)).toBe('Sep 2026 – Jun 2027')
    expect(phaseTimes(doc, new Date(2026, 10, 1))[0].ends).toBe('2027-06')
  })

  test('a phase from Dec 2026 for 12 months ends Nov 2027, and the next one starts Dec 2027', () => {
    const doc = plan([ph('hs', 'High school', '2026-12'), ph('col', 'College', null, ['hs'])])
    expect(spanText(doc, doc.phases[0])).toBe('Dec 2026 – Nov 2027')
    expect(spanText(doc, doc.phases[1])).toBe('Dec 2027 – Nov 2028')
  })

  test('a one-month phase ends the month it starts', () => {
    const doc = plan([ph('gap', 'Summer', '2027-06', [], 1)])
    expect(spanText(doc, doc.phases[0])).toBe('Jun 2027 – Jun 2027')
  })
})
