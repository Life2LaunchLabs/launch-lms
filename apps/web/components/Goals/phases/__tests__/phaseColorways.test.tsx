import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { LAUNCH_BANNERS } from '@components/Looks/looks'
import PhaseCover from '@components/Goals/phases/PhaseCover'
import { colorwayOf, planColorways } from '@components/Goals/phases/PhaseScene'
import { normalize } from '@components/Goals/phases/graph'
import { PhaseHeader } from '@components/Plans/phase-parts'
import type { LifeDoc, Phase } from '@services/life/life'

const phase = (id: string, kind: string, after: string[] = [], extra: Partial<Phase> = {}): Phase =>
  ({ id, title: id, kind, months: 12, lines: [], goals: [], after, ...extra } as unknown as Phase)
const plan = (phases: Phase[]): LifeDoc => ({ start: '2026-09', lengths: true, phases } as unknown as LifeDoc)

// High school → two options after it (college or work) → both lead into a gap year → work.
const PLAN = plan([
  phase('hs', 'school', [], { starts: '2026-09' }),
  phase('college', 'study', ['hs'], { rank: 0 }),
  phase('job', 'work', ['hs'], { rank: 1 }),
  phase('gap', 'gap', ['college', 'job']),
  phase('career', 'work', ['gap']),
])
const sceneOf = (html: string) => html.match(/data-phase-scene="([^"]+)"/)?.[1]

describe('DEV-357 one Launch colorway per phase', () => {
  test('the same phase shows the same colorway on the map and on its phase page, on phone and desktop', () => {
    const map = planColorways(normalize(PLAN))
    for (const p of PLAN.phases) {
      const card = renderToStaticMarkup(<PhaseCover phase={p} colorway={map.get(p.id)} />)
      const css = colorwayOf(p, normalize(PLAN)).css
      expect(sceneOf(card)).toBe(map.get(p.id)!.id)
      for (const layout of ['phone', 'desktop'] as const) {
        const header = renderToStaticMarkup(<PhaseHeader title={p.title} background={css} layout={layout}>page</PhaseHeader>)
        expect(header).toContain('data-colorway')
        expect(header).toContain(map.get(p.id)!.from)
      }
    }
  })

  test('the colorway does not change with the way being looked at or the order phases are listed in', () => {
    const first = planColorways(plan(PLAN.phases))
    const reordered = planColorways(plan([...PLAN.phases].reverse()))
    for (const p of PLAN.phases) expect(reordered.get(p.id)!.id).toBe(first.get(p.id)!.id)
  })

  test('a cover photo, once set, replaces the colorway in both places', () => {
    const p = phase('hs', 'school', [], { cover: { url: 'https://example.org/me.jpg' } } as Partial<Phase>)
    const card = renderToStaticMarkup(<PhaseCover phase={p} doc={PLAN} />)
    expect(card).toContain('src="https://example.org/me.jpg"')
    expect(sceneOf(card) ?? null).toBe(null)
    const header = renderToStaticMarkup(<PhaseHeader title="High school" photoUrl="https://example.org/me.jpg" background={colorwayOf(p, PLAN).css}>page</PhaseHeader>)
    expect(header).toContain('src="https://example.org/me.jpg"')
    expect(header).not.toContain('data-colorway')
  })

  test('a place photo no longer stands in for the colorway', () => {
    const p = phase('hs', 'school', [], { place: 'eugene' })
    const card = renderToStaticMarkup(<PhaseCover phase={p} doc={PLAN} photos={{ eugene: { url: 'https://example.org/eugene.jpg' } } as never} />)
    expect(card).not.toContain('eugene.jpg')
    expect(sceneOf(card)).toBe(colorwayOf(p, PLAN).id)
  })

  test('only Launch colorway tokens are used', () => {
    const ids = new Set(LAUNCH_BANNERS.map((b) => b.id))
    for (const banner of planColorways(PLAN).values()) {
      expect(ids.has(banner.id)).toBe(true)
      expect(LAUNCH_BANNERS).toContain(banner)
    }
  })

  test('phases in a row get different colorways', () => {
    // Six phases of the same kind in a row, then the options and joins of PLAN.
    const row = plan(['a', 'b', 'c', 'd', 'e', 'f'].map((id, i, all) => phase(id, 'work', i ? [all[i - 1]] : [])))
    for (const doc of [row, PLAN]) {
      const colors = planColorways(doc)
      for (const p of doc.phases) {
        for (const parent of p.after || []) expect(colors.get(p.id)!.id).not.toBe(colors.get(parent)!.id)
        for (const q of doc.phases) {
          if (q.id !== p.id && (q.after || []).some((id) => (p.after || []).includes(id))) expect(colors.get(p.id)!.id).not.toBe(colors.get(q.id)!.id)
        }
      }
    }
  })

  test('adding a phase further on never repaints the ones before it', () => {
    const before = planColorways(PLAN)
    const after = planColorways(plan([...PLAN.phases, phase('later', 'work', ['career'])]))
    for (const p of PLAN.phases) expect(after.get(p.id)!.id).toBe(before.get(p.id)!.id)
  })
})
