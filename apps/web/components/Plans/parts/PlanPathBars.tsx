'use client'

import { CaretUp, Flag, Medal } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { PLAN_EDGE, PLAN_FACE, PLAN_FACE_INK } from './planShades'

/**
 * D-2 Plan stage header: the sticky header for the stage you're scrolled to, filled with the plan's color. The
 * progress line counts done steps; the tile opens the stage's details. Make it sticky where it is placed.
 */
export function PlanStageHeader({ number, name, done, total, onDetails, className }: {
  number: number
  name: string
  done: number
  total: number
  onDetails?: () => void
  className?: string
}) {
  return <div className={cn('flex items-center gap-3 rounded-2xl py-3 pl-4 pr-3', className)} style={{ background: PLAN_FACE, color: PLAN_FACE_INK, boxShadow: `0 4px 0 ${PLAN_EDGE}` }}>
    <div className="grid min-w-0 flex-1 gap-0.5">
      <p className="truncate text-xs font-extrabold uppercase leading-4 tracking-[0.04em]">{tr('plans.stage_header.progress', 'Stage {{number}} · {{done}} of {{total}} done', { number, done, total })}</p>
      <h2 className="truncate text-lg font-bold leading-6 tracking-[-0.02em]">{name}</h2>
    </div>
    {onDetails ? <button type="button" onClick={onDetails} aria-label={tr('plans.stage_header.details', 'Stage details')}
      className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/20 transition-colors hover:bg-white/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current">
      <Flag size={24} weight="bold" aria-hidden="true" />
    </button> : null}
  </div>
}

/** D-3 Finish stage bar: at the bottom of each stage, disabled until every required step in it is done. */
export function FinishStageBar({ number, ready, onFinish, finishing = false, className }: { number: number; ready: boolean; onFinish?: () => void; finishing?: boolean; className?: string }) {
  return <button type="button" onClick={onFinish} disabled={!ready || finishing} aria-disabled={!ready || undefined}
    className={cn('flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-[15px] font-semibold leading-[22px] tracking-[-0.02em] transition-[transform,box-shadow] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-good',
      ready ? 'bg-good text-card shadow-[0_4px_0_color-mix(in_srgb,hsl(var(--good))_76%,#000)] hover:brightness-105 active:translate-y-[3px] active:shadow-[0_1px_0_color-mix(in_srgb,hsl(var(--good))_76%,#000)] disabled:opacity-70' : 'cursor-not-allowed bg-muted text-muted-foreground shadow-[0_4px_0_hsl(var(--edge)/0.7)]', className)}>
    <Medal size={24} weight="bold" aria-hidden="true" />
    {tr('plans.finish_stage.label', 'Finish stage {{number}}', { number })}
  </button>
}

/**
 * D-4 Up chip: shows once you've scrolled past steps that need you (sent back, or due within 3 days) and counts
 * them; tapping scrolls back to the first one.
 */
export function UpChip({ count, onClick, className }: { count: number; onClick?: () => void; className?: string }) {
  if (count < 1) return null
  return <button type="button" onClick={onClick}
    className={cn('inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-card py-2 pl-2.5 pr-3.5 text-[13px] font-semibold leading-[18px] tracking-[-0.02em] text-late shadow-[0_3px_0_hsl(var(--border)/0.6)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-late', className)}>
    <CaretUp size={24} weight="bold" aria-hidden="true" />
    {count === 1 ? tr('plans.up_chip.one', '1 step needs you') : tr('plans.up_chip.many', '{{count}} steps need you', { count })}
  </button>
}
