'use client'

import type { ReactNode } from 'react'
import { CaretRight, DotsSixVertical, Eye, Briefcase, UsersThree, Warning, type Icon } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { PLAN_FACE, PLAN_FACE_INK, PLAN_SOFT } from '@components/Plans/parts/planShades'

/** The marks a builder step row can carry (D-16, PB-20): a moved step to confirm, staff marks done, reviewed, and its outcome. */
export type BuilderStepMark = 'confirm' | 'staff' | 'reviewed' | 'outcome'

const MARKS: Record<BuilderStepMark, { icon: Icon; className: string; label: () => string }> = {
  confirm: { icon: Warning, className: 'bg-late-soft text-late', label: () => tr('plans.builder_row.confirm', 'Check') },
  staff: { icon: UsersThree, className: 'bg-muted text-muted-foreground', label: () => tr('plans.builder_row.staff', 'Staff marks done') },
  reviewed: { icon: Eye, className: 'bg-ask-soft text-ask', label: () => tr('plans.builder_row.reviewed', 'Reviewed') },
  outcome: { icon: Briefcase, className: 'bg-brand-soft text-brand-ink', label: () => tr('plans.builder_row.outcome', 'Portfolio') },
}

export function BuilderStepMarkChip({ mark, label }: { mark: BuilderStepMark; label?: string }) {
  const look = MARKS[mark]
  const Glyph = look.icon
  return <span className={cn('inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-[3px] text-xs font-medium leading-4', look.className)} data-mark={mark}>
    <Glyph size={12} weight="bold" aria-hidden="true" />{label || look.label()}
  </span>
}

/**
 * D-16 Plan builder step row: one step in a stage's list with its parts summary and staff settings at a glance
 * (PB-20). Default, selected (the step open in the panel) and activity (an org-made activity, a solid tile).
 * Pass a drag handle's props through `grip` where the list can be reordered.
 */
export function BuilderStepRow({ title, summary, icon: Glyph, selected = false, activity = false, marks = [], onOpen, grip, className }: {
  title: string
  summary?: ReactNode
  icon: Icon
  selected?: boolean
  activity?: boolean
  marks?: (BuilderStepMark | { mark: BuilderStepMark; label: string })[]
  onOpen?: () => void
  grip?: ReactNode
  className?: string
}) {
  const chips = marks.length ? marks.map((item) => typeof item === 'string' ? <BuilderStepMarkChip key={item} mark={item} /> : <BuilderStepMarkChip key={item.mark} mark={item.mark} label={item.label} />) : null
  return <div className={cn('flex items-center gap-3 rounded-[14px] bg-card py-3 pl-2.5 pr-3.5', selected ? 'border-2' : 'border border-border', className)} style={selected ? { borderColor: PLAN_FACE } : undefined} data-selected={selected || undefined}>
    {grip ?? <DotsSixVertical size={16} weight="bold" className="shrink-0 text-muted-foreground" aria-hidden="true" />}
    <button type="button" onClick={onOpen} aria-current={selected || undefined} className="-m-1 flex min-w-0 flex-1 items-center gap-3 rounded-[10px] p-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-[var(--plan-face,hsl(var(--brand)))]">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px]" style={activity ? { background: PLAN_FACE, color: PLAN_FACE_INK } : { background: PLAN_SOFT, color: PLAN_FACE }} aria-hidden="true"><Glyph size={18} weight="bold" /></span>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="truncate text-[15px] font-semibold leading-[22px] tracking-[-0.02em] text-foreground">{title}</span>
        {summary ? <span className="truncate text-[13px] leading-[18px] tracking-[-0.02em] text-muted-foreground">{summary}</span> : null}
        {chips ? <span className="mt-1 flex flex-wrap gap-1.5 sm:hidden">{chips}</span> : null}
      </span>
      {chips ? <span className="hidden shrink-0 items-center gap-1.5 sm:flex">{chips}</span> : null}
      <CaretRight size={16} weight="bold" className="shrink-0 text-muted-foreground" aria-hidden="true" />
    </button>
  </div>
}
