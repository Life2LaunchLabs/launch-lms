import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import type { PathwayKey, PathwayProfiler } from '@services/portfolio/records'
import { PathwayBars, PathwayResult } from '../pathway/PathwayFlow'
import { ResultPicture } from '../ResultView'
import { needsTiebreak, outcome, shownFrom, topCards, totals } from '../pathway/scoring'

const KEYS: PathwayKey[] = ['care', 'create', 'build', 'explore']
const PROFILER = {
  pathways: KEYS.map((key) => ({ key, label: key[0].toUpperCase() + key.slice(1), meaning: `${key} meaning`, saturday: `${key} saturday` })),
  cards: KEYS.flatMap((key) => [1, 2, 3, 4, 5].map((n) => ({ key: `${key}${n}`, pathway: key, title: `${key} card ${n}`, line: '' }))),
  scale: [], strengths: [], causes: [], worries: [], max_strengths: 3, max_causes: 3, min: 5, max: 25, tie_gap: 2, exploring_at: 12,
} as PathwayProfiler
const rate = (by: Partial<Record<PathwayKey, number>>) => Object.fromEntries(PROFILER.cards.map((card) => [card.key, by[card.pathway] ?? 1]))

describe('pathway profiler scoring (C-8), the same as the API', () => {
  test('each pathway sums its five cards and the highest is the pathway', () => {
    const sums = totals(PROFILER, rate({ build: 5, create: 2 }))
    expect(sums).toEqual({ care: 5, create: 10, build: 25, explore: 5 })
    expect(outcome(PROFILER, sums, null)).toEqual({ pathway: 'build', also: null })
  })

  test('the top two within 2 points ask the tie-breaker; skipped, both are named', () => {
    const sums = totals(PROFILER, { ...rate({ build: 4, create: 4 }), create1: 3 })
    expect(needsTiebreak(PROFILER, sums)).toBe(true)
    expect(outcome(PROFILER, sums, null)).toEqual({ pathway: 'build', also: 'create' })
    expect(outcome(PROFILER, sums, 'create')).toEqual({ pathway: 'create', also: null })
  })

  test('no pathway above 12 is still exploring', () => {
    const sums = totals(PROFILER, rate({ care: 2, create: 2, build: 2, explore: 2 }))
    expect(outcome(PROFILER, sums, null)).toEqual({ pathway: null, also: null })
    const html = renderToStaticMarkup(<PathwayResult profiler={PROFILER} shown={{ pathway: null, also: null, scores: sums, top_cards: [] }} />)
    expect(html.includes('Still exploring')).toBe(true)
  })

  test('the result shows the three highest-rated cards and all four pathways as bars', () => {
    const ratings = { ...rate({}), explore3: 5, build2: 4, care5: 4 }
    expect(topCards(PROFILER, ratings)).toEqual(['explore card 3', 'care card 5', 'build card 2'])
    const shown = shownFrom(PROFILER, { ratings, tiebreak: null, strengths: [], causes: ['1'] })
    const html = renderToStaticMarkup(<PathwayBars profiler={PROFILER} scores={shown.scores} />)
    for (const key of KEYS) expect(html.includes(`${key[0].toUpperCase() + key.slice(1)} `)).toBe(true)
  })

  test('the bars run from most to least and a tie-breaker point shows on the pathway it picked', () => {
    const sums = totals(PROFILER, { ...rate({ build: 4, create: 4 }), create1: 3 })
    const shown = shownFrom(PROFILER, { ratings: { ...rate({ build: 4, create: 4 }), create1: 3 }, tiebreak: 'create', strengths: [], causes: ['1'] })
    expect(shown.scores.create).toBe(sums.create + 1)
    const html = renderToStaticMarkup(<PathwayBars profiler={PROFILER} scores={{ care: 6, create: 9, build: 20, explore: 12 }} />)
    const at = (label: string) => html.indexOf(`aria-label="${label} `)
    expect(at('Build') < at('Explore') && at('Explore') < at('Create') && at('Create') < at('Care')).toBe(true)
  })

  test('DEV-366 after a tie-breaker the pathway the result names is the top bar, on the result page and What I am like', () => {
    // Care 17 and Build 16 ask the tie-breaker; picking Build gives it a point, so both read 17.
    const ratings = { ...rate({ care: 3, build: 3 }), care1: 5, build1: 4 }
    const sums = totals(PROFILER, ratings)
    expect([sums.care, sums.build]).toEqual([17, 16])
    const shown = shownFrom(PROFILER, { ratings, tiebreak: 'build', strengths: [], causes: ['1'] })
    expect(shown.pathway).toBe('build')
    expect([shown.scores.care, shown.scores.build]).toEqual([17, 17])
    const first = (html: string) => html.match(/role="listitem" aria-label="(\w+) /)?.[1]
    expect(first(renderToStaticMarkup(<PathwayResult profiler={PROFILER} shown={shown} />))).toBe('Build')
    const saved = renderToStaticMarkup(<ResultPicture result={{ data: { template: 'pathway', pathway: 'build', scores: shown.scores } }} />)
    expect(first(saved)).toBe('Build')
    // Without a named pathway (still exploring) ties keep the profiler's order.
    expect(first(renderToStaticMarkup(<PathwayBars profiler={PROFILER} scores={shown.scores} />))).toBe('Care')
  })
})
