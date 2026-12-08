import { THRESHOLD_SECTIONS } from '@components/Plans/threshold-parts/sections'
import type { LifeDoc, Phase } from '@services/life/life'
import { money, phaseOffset, type Projection } from '@components/LifePlan/model'
import { tr } from '@/lib/tr'

/** A phase's planning areas, kept apart from its goals (PH-11): each shows how far it is planned until it is. */
export type AreaKey = 'details' | 'budget' | 'next' | 'resources'
export interface AreaState {
  area: AreaKey
  /** Planning: done out of all. Left out once planned, and always for Resources (PH-13). */
  progress?: { done: number; total: number }
  /** Planned (or Resources): one fact in place of the progress (PH-12, PH-13). */
  line?: string
  planned: boolean
}

/** A phase's details (PH-15), in the order the details list shows them, and whether each is set. */
export function detailItems(phase: Phase) {
  return [
    { key: 'date' as const, done: !phase.undated },
    { key: 'place' as const, done: Boolean(phase.place || phase.places?.length) },
    { key: 'living' as const, done: Boolean(phase.living) },
    { key: 'household' as const, done: phase.household != null },
    { key: 'doing' as const, done: Boolean(phase.activities?.length) },
  ]
}

/** What comes in and goes out in an average month of the phase, from the budget's projection. */
export function monthly(line: LifeDoc, phase: Phase, projection: Projection | null) {
  if (!projection || !phase.lines.length) return null
  const off = phaseOffset(line, phase.id), months = Math.max(1, phase.months)
  const avg = (series: number[]) => series.slice(off, off + months).reduce((a, b) => a + b, 0) / months
  return { inn: avg(projection.inn), out: avg(projection.out) }
}

export interface PlanningInput {
  phase: Phase
  money: { inn: number; out: number } | null
  /** The phases that could come after this one; `picked` is the one the learner is going for. */
  /** The threshold out of the phase (D-29, TR-01): how many of its five sections are open, and the option chosen. */
  next: { options: number; picked?: string | null; open?: number }
  resources: { fresh: number; saved: number }
}

/**
 * The four planning areas of a phase, as their cards show them. Details: how many of its five are set, and once
 * all are it leaves the row (PH-12). Budget: started, money coming in, costs going out; once planned, what is left
 * each month. Threshold: how many of its five sections are open; once an option is chosen, its name. Resources never has progress:
 * new picks, else what was saved (PH-13).
 */
export function planningAreas({ phase, money: m, next, resources }: PlanningInput): AreaState[] {
  const details = detailItems(phase)
  const detailsDone = details.filter((item) => item.done).length
  const budgetSteps = [phase.lines.length > 0, !!m && m.inn >= 1, !!m && m.out >= 1]
  const budgetDone = budgetSteps.filter(Boolean).length
  return [
    detailsDone === details.length ? { area: 'details', planned: true, line: tr('plans.planning.all_set', 'All set') } : { area: 'details', planned: false, progress: { done: detailsDone, total: details.length } },
    budgetDone === budgetSteps.length && m ? { area: 'budget', planned: true, line: tr('plans.planning.per_month', '{{amount}}/mo', { amount: money(m.inn - m.out, { sign: true }) }) } : { area: 'budget', planned: false, progress: { done: budgetDone, total: budgetSteps.length } },
    next.picked ? { area: 'next', planned: true, line: next.picked } : { area: 'next', planned: false, progress: { done: Math.max(1, Math.min(THRESHOLD_SECTIONS.length, next.open || 1)), total: THRESHOLD_SECTIONS.length } },
    { area: 'resources', planned: true, line: resources.fresh ? tr('plans.planning.new', '{{count}} new', { count: resources.fresh }) : resources.saved ? tr('plans.planning.saved', '{{count}} saved', { count: resources.saved }) : tr('plans.planning.find_some', 'Find some') },
  ]
}

/** The row under the header: every area but Details once its details are all set (PH-12). */
export const inRow = (areas: AreaState[]) => areas.filter((item) => !(item.area === 'details' && item.planned))

/** How many of the areas that have progress are planned: "1 of 3 done". */
export function plannedCount(areas: AreaState[]) {
  const counted = areas.filter((item) => item.area !== 'resources')
  return { done: counted.filter((item) => item.planned).length, total: counted.length }
}

/** The phase the learner picked to come next: the only one after it that isn't a skip (TR-19: no phase is a mere idea). */
export function pickedNext(after: Phase[]): Phase | null {
  const real = after.filter((p) => !p.pass)
  if (real.length === 1) return real[0]
  return null
}
