import React from 'react'
import { cn } from '@/lib/utils'
import { LAUNCH_BANNERS } from '@components/Looks/looks'
import type { LifeDoc, Phase } from '@services/life/life'

/**
 * A phase's picture until the learner sets a photo (DEV-351, DEV-357): one of the Launch colorways as a gradient,
 * with grain and one soft halftone shape. The colorway starts from what the learner is mostly doing, and phases
 * next to each other never share one, so a phase reads the same on the map and on its page and stands apart from
 * its neighbors. A new goal's header is drawn the same way (PlanHeader).
 */
const COLORWAY: Record<string, string> = { school: 'blue', study: 'explore', work: 'build', gap: 'create', family: 'care', other: 'sunrise' }
export type Banner = (typeof LAUNCH_BANNERS)[number]

const byIdOf = (id: string) => LAUNCH_BANNERS.find((item) => item.id === id) || LAUNCH_BANNERS[0]

/** The colorway a kind of phase starts from. */
export function phaseColorway(kind?: string): Banner {
  return byIdOf(COLORWAY[kind || ''] || 'blue')
}

/**
 * Every phase's colorway in a plan: its kind's colorway unless a phase next to it that already has one (one it
 * comes after, one after it, or an option beside it) took it; then the next free colorway. Phases are taken from
 * the start of the plan on (options in their order), not in the list's order, which follows the way being looked
 * at; so the map, the phase page and the budget give a phase the same colorway, every pair of neighbors differs,
 * and adding a phase further on never repaints the ones before it.
 */
const memo = new WeakMap<object, Map<string, Banner>>()
export function planColorways(doc: Pick<LifeDoc, 'phases'>): Map<string, Banner> {
  const phases = doc.phases || []
  const cached = memo.get(phases)
  if (cached) return cached
  const out = new Map<string, Banner>()
  const byId = new Map(phases.map((p) => [p.id, p]))
  const depth = new Map<string, number>()
  const depthOf = (p: Phase, seen: Set<string> = new Set()): number => {
    const known = depth.get(p.id)
    if (known != null) return known
    seen.add(p.id)
    const parents = (p.after || []).map((id) => byId.get(id)).filter((x): x is Phase => !!x && !seen.has(x.id))
    const d = parents.length ? Math.max(...parents.map((x) => depthOf(x, seen))) + 1 : 0
    depth.set(p.id, d)
    return d
  }
  const ordered = [...phases].sort((a, b) => depthOf(a) - depthOf(b) || (a.rank ?? 0) - (b.rank ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  for (const p of ordered) {
    const after = p.after || []
    const avoid = new Set<string>()
    for (const q of phases) {
      const taken = out.get(q.id)
      if (!taken || q.id === p.id) continue
      const qAfter = q.after || []
      if (after.includes(q.id) || qAfter.includes(p.id) || qAfter.some((id) => after.includes(id))) avoid.add(taken.id)
    }
    const start = LAUNCH_BANNERS.findIndex((item) => item.id === phaseColorway(p.kind).id)
    let chosen = LAUNCH_BANNERS[start]
    for (let i = 0; i < LAUNCH_BANNERS.length; i++) {
      const candidate = LAUNCH_BANNERS[(start + i) % LAUNCH_BANNERS.length]
      if (!avoid.has(candidate.id)) { chosen = candidate; break }
    }
    out.set(p.id, chosen)
  }
  memo.set(phases, out)
  return out
}

/** One phase's colorway in its plan; without the plan, its kind's. */
export function colorwayOf(phase: Pick<Phase, 'id' | 'kind'>, doc?: Pick<LifeDoc, 'phases'> | null): Banner {
  return (doc && planColorways(doc).get(phase.id)) || phaseColorway(phase.kind)
}

export default function PhaseScene({ kind, colorway, past = false, className }: { kind?: string; colorway?: Banner; past?: boolean; className?: string }) {
  const banner = colorway || phaseColorway(kind)
  return <span data-phase-scene={banner.id} className={cn('block', past && 'saturate-[.55]', className)} style={{ background: banner.css }} aria-hidden="true" />
}
