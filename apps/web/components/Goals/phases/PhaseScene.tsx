import React from 'react'
import { cn } from '@/lib/utils'
import { LAUNCH_BANNERS } from '@components/Looks/looks'

/**
 * A phase's picture until it has a photo (DEV-351): one of the Launch colorways as a gradient, with grain and one
 * soft halftone shape, no cutouts. The colorway follows what the learner is mostly doing, so phases tell apart at a
 * glance. A new goal's header is drawn the same way (PlanHeader).
 */
const COLORWAY: Record<string, string> = { school: 'blue', study: 'explore', work: 'build', gap: 'create', family: 'care', other: 'sunrise' }

export function phaseColorway(kind?: string) {
  const id = COLORWAY[kind || ''] || 'blue'
  return LAUNCH_BANNERS.find((item) => item.id === id) || LAUNCH_BANNERS[0]
}

export default function PhaseScene({ kind, past = false, className }: { kind?: string; past?: boolean; className?: string }) {
  return <span data-phase-scene={phaseColorway(kind).id} className={cn('block', past && 'saturate-[.55]', className)} style={{ background: phaseColorway(kind).css }} aria-hidden="true" />
}
