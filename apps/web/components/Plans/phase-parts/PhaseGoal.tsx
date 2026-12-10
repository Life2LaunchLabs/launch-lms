'use client'

import type { ReactNode } from 'react'
import { CaretRight, type Icon } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { PLAN_ACCENT, PLAN_FACE } from '@components/Plans/parts/planShades'

/** The goal's plan color as a light tint behind its steps; it follows the theme. */
const TINT = 'color-mix(in srgb,var(--plan-face,hsl(var(--brand))) 9%,transparent)'

/**
 * D-27 Phase step card: a step under its goal on the phase page, tinted in the goal's plan color with the step
 * kind's icon. Needs attention (sent back, overdue) turns the line under the title red. Wrap the goal in
 * planVars() so the tint is its plan's.
 */
export function PhaseStepCard({ title, meta, chip, icon: Glyph, attention = false, onOpen, className }: {
  title: string
  meta?: ReactNode
  /** The goal it belongs to (GoalChip), before the line under the title, on the Today list (DEV-353). */
  chip?: ReactNode
  icon: Icon
  attention?: boolean
  onOpen?: () => void
  className?: string
}) {
  return <button type="button" onClick={onOpen} data-attention={attention || undefined}
    className={cn('flex w-full min-w-0 items-center gap-3 rounded-[18px] py-3 pl-3 pr-4 text-left transition-[filter] hover:brightness-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--plan-face,hsl(var(--brand)))]', className)}
    style={{ background: TINT }}>
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[14px] bg-card" style={{ color: PLAN_ACCENT }} aria-hidden="true"><Glyph size={20} weight="bold" /></span>
    <span className="grid min-w-0 flex-1 gap-0.5">
      <span className="truncate text-[15px] font-bold leading-[1.25] text-foreground">{title}</span>
      {chip ? <span className="flex min-w-0 items-center gap-2">{chip}{meta ? <span className={cn('min-w-0 flex-1 truncate text-xs font-bold leading-[1.3]', attention ? 'text-late' : 'text-muted-foreground')}>{meta}</span> : null}</span>
        : meta ? <span className={cn('truncate text-xs font-bold leading-[1.3]', attention ? 'text-late' : 'text-muted-foreground')}>{meta}</span> : null}
    </span>
  </button>
}

/** D-28 Phase goal header: the goal's name with its progress bar and count; it opens the whole plan. */
export function PhaseGoalHeader({ name, done, total, onOpen, className }: { name: string; done: number; total: number; onOpen?: () => void; className?: string }) {
  const share = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0
  return <button type="button" onClick={onOpen} aria-label={tr('plans.phase_goal.open', '{{name}}, {{done}} of {{total}} steps done', { name, done, total })}
    className={cn('flex w-full min-w-0 items-center gap-2.5 rounded-lg pl-1 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--plan-face,hsl(var(--brand)))]', className)}>
    <span className="min-w-0 flex-1 truncate text-[17px] font-extrabold leading-[1.3] text-foreground">{name}</span>
    <span className="h-1.5 w-[52px] shrink-0 overflow-hidden rounded-full bg-muted" aria-hidden="true"><span className="block h-full rounded-full" style={{ width: `${share}%`, background: PLAN_FACE }} /></span>
    <span className="shrink-0 text-xs font-extrabold leading-[1.3] text-muted-foreground" aria-hidden="true">{done}/{total}</span>
    <CaretRight size={18} weight="bold" className="shrink-0 text-muted-foreground" aria-hidden="true" />
  </button>
}
