'use client'

import type { ReactNode } from 'react'
import { CaretDown, CaretUp, Flag, Medal } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { PLAN_ACCENT, PLAN_SOFT } from './planShades'

/**
 * Plan stage header: a soft tint of the plan's color with the stage's done count and name, and a tile that opens the
 * stage's details. The staff path and plan preview use it; the learner's goal page uses the stage divider (D-2).
 */
export function PlanStageHeader({ number, name, done, total, onDetails, label, className }: {
  number: number
  name: string
  done: number
  total: number
  onDetails?: () => void
  /** The stage's own word for its place, such as "Semester 1"; "Stage {{number}}" by default. */
  label?: string
  className?: string
}) {
  return <div className={cn('flex items-center gap-3 rounded-2xl py-3 pl-4 pr-3', className)} style={{ background: PLAN_SOFT }}>
    <div className="grid min-w-0 flex-1 gap-0.5">
      <p className="truncate text-xs font-extrabold uppercase leading-4 tracking-[0.04em]" style={{ color: PLAN_ACCENT }}>{label ? tr('plans.stage_header.progress_named', '{{label}} · {{done}} of {{total}} done', { label, done, total }) : tr('plans.stage_header.progress', 'Stage {{number}} · {{done}} of {{total}} done', { number, done, total })}</p>
      <h2 className="truncate text-lg font-bold leading-6 tracking-[-0.02em] text-foreground">{name}</h2>
    </div>
    {onDetails ? <button type="button" onClick={onDetails} aria-label={tr('plans.stage_header.details', 'Stage details')}
      className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-card transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2" style={{ color: PLAN_ACCENT }}>
      <Flag size={20} weight="bold" aria-hidden="true" />
    </button> : null}
  </div>
}

/**
 * D-2 Stage divider: the stage's place and name between two thin lines, on the page background. On the goal page it
 * sticks under the plan header (D-33) while its stage scrolls; the next stage's divider pushes it out.
 */
export function PlanStageDivider({ label, name, quiet = false, end, className }: {
  /** The stage's place, such as "Stage 1" or the stage's own word for it ("Semester 1"). */
  label?: string
  name: string
  /** A stage the goal hasn't reached: its name in the muted color. */
  quiet?: boolean
  /** Something small on the right edge, such as the stage's menu. */
  end?: ReactNode
  className?: string
}) {
  return <div data-stage-divider="" className={cn('pb-1.5 pt-[18px]', className)}>
    <div className="relative flex items-center gap-3">
      <span aria-hidden="true" className="h-px flex-1 bg-border" />
      <div className="grid justify-items-center gap-0.5 text-center">
        {label ? <span className="text-xs font-extrabold uppercase leading-4 tracking-[0.04em] text-muted-foreground">{label}</span> : null}
        {/* The heading is the stage's name alone, as the stage header's was. */}
        <h2 className={cn('text-[13px] font-semibold leading-[18px] tracking-[-0.02em]', quiet ? 'text-muted-foreground' : 'text-foreground')}>{name}</h2>
      </div>
      <span aria-hidden="true" className="h-px flex-1 bg-border" />
      {end ? <span className="absolute right-0">{end}</span> : null}
    </div>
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
 * them; tapping scrolls back to the first one. `down` points it the other way, for steps still below the screen.
 */
export function UpChip({ count, onClick, down = false, className, ...rest }: { count: number; onClick?: () => void; down?: boolean; className?: string; 'data-needs-you'?: string }) {
  if (count < 1) return null
  const Caret = down ? CaretDown : CaretUp
  return <button type="button" onClick={onClick} {...rest}
    className={cn('inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-card py-2 pl-2.5 pr-3.5 text-[13px] font-semibold leading-[18px] tracking-[-0.02em] text-late shadow-[0_3px_0_hsl(var(--border)/0.6)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-late', className)}>
    <Caret size={18} weight="bold" aria-hidden="true" />
    {count === 1 ? tr('plans.up_chip.one', '1 step needs you') : tr('plans.up_chip.many', '{{count}} steps need you', { count })}
  </button>
}
