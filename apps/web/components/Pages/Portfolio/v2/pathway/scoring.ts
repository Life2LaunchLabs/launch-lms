import type { PathwayKey, PathwayProfiler, ProfilerAnswers } from '@services/portfolio/records'

// The pathway profiler's scoring, the same as the API's (services/pathway_profiler.py), so the flow knows when
// to ask the tie-breaker and can show the result before an activity is finished. The API's result is the one kept.

export type Totals = Record<PathwayKey, number>
export type Outcome = { pathway: PathwayKey | null; also: PathwayKey | null }

export function totals(profiler: Pick<PathwayProfiler, 'pathways' | 'cards'>, ratings: Record<string, number>): Totals {
  const sums = Object.fromEntries(profiler.pathways.map((item) => [item.key, 0])) as Totals
  for (const card of profiler.cards) sums[card.pathway] += Number(ratings[card.key] || 0)
  return sums
}

export function ranked(profiler: Pick<PathwayProfiler, 'pathways'>, sums: Totals): PathwayKey[] {
  const order = profiler.pathways.map((item) => item.key)
  return [...order].sort((a, b) => sums[b] - sums[a] || order.indexOf(a) - order.indexOf(b))
}

export function needsTiebreak(profiler: Pick<PathwayProfiler, 'pathways' | 'tie_gap' | 'exploring_at'>, sums: Totals): boolean {
  const [top, second] = ranked(profiler, sums)
  return sums[top] > profiler.exploring_at && sums[top] - sums[second] <= profiler.tie_gap
}

export function outcome(profiler: Pick<PathwayProfiler, 'pathways' | 'tie_gap' | 'exploring_at'>, sums: Totals, tiebreak: PathwayKey | null): Outcome {
  const [top, second] = ranked(profiler, sums)
  if (sums[top] <= profiler.exploring_at) return { pathway: null, also: null }
  if (needsTiebreak(profiler, sums)) return tiebreak === top || tiebreak === second ? { pathway: tiebreak, also: null } : { pathway: top, also: second }
  return { pathway: top, also: null }
}

/** The three cards rated highest, in card order on ties. */
export function topCards(profiler: Pick<PathwayProfiler, 'cards'>, ratings: Record<string, number>): string[] {
  const order = profiler.cards.map((card) => card.key)
  return [...profiler.cards].sort((a, b) => Number(ratings[b.key] || 0) - Number(ratings[a.key] || 0) || order.indexOf(a.key) - order.indexOf(b.key)).slice(0, 3).map((card) => card.title)
}

/** What the result page shows, from answers just given or a saved result's data. */
export type PathwayShown = { pathway: PathwayKey | null; also: PathwayKey | null; scores: Totals; top_cards: string[] }
export function shownFrom(profiler: PathwayProfiler, answers: ProfilerAnswers): PathwayShown {
  const sums = totals(profiler, answers.ratings)
  // The pathway the tie-breaker picks gets one more point, as the API keeps it.
  const tie = answers.tiebreak && needsTiebreak(profiler, sums) ? { [answers.tiebreak]: (sums[answers.tiebreak] || 0) + 1 } : {}
  return { ...outcome(profiler, sums, answers.tiebreak), scores: { ...sums, ...tie }, top_cards: topCards(profiler, answers.ratings) }
}
