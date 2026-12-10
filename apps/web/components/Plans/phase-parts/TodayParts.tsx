'use client'

import type { ReactNode } from 'react'
import { CaretDown, Check, Plus } from '@phosphor-icons/react'
import { Button } from '@components/ui/button'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { PLAN_ACCENT, PLAN_FACE, PLAN_FACE_INK } from '@components/Plans/parts/planShades'

/** The brand color the phase page's own marks use (the selected tab, Start here, the day's segments). */
export const PHASE_BRAND = 'var(--org-primary-color)'
const share = (done: number, total: number) => (total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0)

/**
 * Goal chip: the goal a step belongs to, its icon and name in the goal's color on a 20% tint. Wrap it (or
 * the card it sits in) in planVars() for the goal's color.
 */
export function GoalChip({ name, icon, className }: { name: string; icon?: ReactNode; className?: string }) {
  return <span data-goal-chip="" className={cn('inline-flex min-w-0 max-w-full shrink-0 items-center gap-[5px] rounded-full py-[3px] pl-[7px] pr-[9px] text-[11px] font-semibold leading-[1.3]', className)}
    style={{ background: `color-mix(in srgb,${PLAN_FACE} 20%,transparent)`, color: PLAN_ACCENT }}>
    {icon ? <span className="grid size-3.5 shrink-0 place-items-center [&>svg]:size-3.5" aria-hidden="true">{icon}</span> : null}
    <span className="truncate">{name}</span>
  </span>
}

/** Today count: "Today", "x of y done" and one segment per step, filled for each step finished today. */
export function TodayCount({ done, total, title = tr('plans.today.today', 'Today') }: { done: number; total: number; title?: string }) {
  return <div className="grid gap-2.5">
    <div className="flex items-baseline gap-2">
      <h2 className="min-w-0 flex-1 text-[22px] font-bold leading-[1.2] text-foreground">{title}</h2>
      <span className="shrink-0 text-[13px] font-semibold text-muted-foreground">{tr('plans.today.done_of', '{{done}} of {{total}} done', { done, total })}</span>
    </div>
    {total > 0 ? <div role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label={tr('plans.today.done_of', '{{done}} of {{total}} done', { done, total })} className="flex gap-1">
      {Array.from({ length: total }, (_, i) => <span key={i} data-filled={i < done || undefined} className="h-1.5 min-w-0 flex-1 rounded-[3px]" style={{ background: i < done ? PHASE_BRAND : 'hsl(var(--muted))' }} />)}
    </div> : null}
  </div>
}

/**
 * Start here card: the one step to do first (sent back, then overdue, then due soonest, then up next), with
 * its goal chip, why it's first and a Start button.
 */
export function StartHereCard({ title, note, chip, onStart, className }: { title: string; note?: ReactNode; chip?: ReactNode; onStart?: () => void; className?: string }) {
  return <article data-start-here="" className={cn('grid min-w-0 gap-2 rounded-[20px] border-[1.5px] bg-card p-[18px]', className)} style={{ borderColor: PHASE_BRAND }}>
    <div className="flex min-w-0 items-center gap-1.5">
      <span className="min-w-0 flex-1 text-[11px] font-extrabold uppercase tracking-[0.08em]" style={{ color: PHASE_BRAND }}>{tr('plans.today.start_here', 'Start here')}</span>
      {chip}
    </div>
    <h3 className="text-[19px] font-bold leading-[1.25] text-foreground">{title}</h3>
    {note ? <p className="text-[13px] font-medium leading-[1.4] text-muted-foreground">{note}</p> : null}
    <div className="pt-1.5"><Button variant="brand" onClick={onStart} className="h-auto rounded-full px-[22px] py-2.5 text-sm normal-case tracking-normal shadow-none active:translate-y-0 active:shadow-none">{tr('plans.today.start', 'Start')}</Button></div>
  </article>
}

/** Done today row: the steps finished today, folded into one line that Show opens. */
export function DoneTodayRow({ count, open, onToggle, children }: { count: number; open: boolean; onToggle: () => void; children?: ReactNode }) {
  return <div className="grid gap-2">
    <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2" style={{ outlineColor: PHASE_BRAND }}>
      <span className="grid size-[22px] shrink-0 place-items-center rounded-full" style={{ background: `color-mix(in srgb,${PHASE_BRAND} 18%,transparent)`, color: PHASE_BRAND }} aria-hidden="true"><Check size={14} weight="bold" /></span>
      <span className="min-w-0 flex-1 text-[13px] font-semibold text-muted-foreground">{tr('plans.today.done_today', '{{count}} done today', { count })}</span>
      <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-foreground">{open ? tr('plans.today.hide', 'Hide') : tr('plans.today.show', 'Show')}<CaretDown size={14} weight="bold" className={cn('transition-transform', open && 'rotate-180')} aria-hidden="true" /></span>
    </button>
    {open ? children : null}
  </div>
}

/**
 * Goal card: one of the learner's goals under the Today list, in its own color: a tint of the goal's color,
 * an icon tile and a progress bar. It opens the goal. Wrap it in planVars() for the goal's color.
 */
export function PhaseGoalCard({ name, icon, done, total, onOpen, className }: { name: string; icon?: ReactNode; done: number; total: number; onOpen?: () => void; className?: string }) {
  return <button type="button" onClick={onOpen} data-goal-card="" aria-label={tr('plans.phase_goal.open', '{{name}}, {{done}} of {{total}} steps done', { name, done, total })}
    className={cn('flex w-full min-w-0 items-center gap-3 rounded-[18px] border py-3 pl-3 pr-3.5 text-left transition-[filter] hover:brightness-[1.04] focus-visible:outline-2 focus-visible:outline-offset-2', className)}
    style={{ background: `color-mix(in srgb,${PLAN_FACE} 12%,hsl(var(--popover)))`, borderColor: `color-mix(in srgb,${PLAN_FACE} 35%,transparent)`, outlineColor: PLAN_FACE }}>
    <span className="grid size-10 shrink-0 place-items-center rounded-xl [&>svg]:size-[22px]" style={{ background: PLAN_FACE, color: PLAN_FACE_INK }} aria-hidden="true">{icon}</span>
    <span className="grid min-w-0 flex-1 gap-[7px]" aria-hidden="true">
      <span className="flex min-w-0 items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{name}</span>
        <span className="shrink-0 text-xs font-semibold text-muted-foreground">{tr('plans.today.of', '{{done}} of {{total}}', { done, total })}</span>
      </span>
      <span className="h-1.5 overflow-hidden rounded-[3px]" style={{ background: `color-mix(in srgb,${PLAN_FACE} 22%,transparent)` }}><span className="block h-full rounded-[3px]" style={{ width: `${share(done, total)}%`, background: PLAN_FACE }} /></span>
    </span>
  </button>
}

/** The heading over the goal cards, with Add (opens New goal). */
export function GoalsHeading({ onAdd, busy }: { onAdd?: () => void; busy?: boolean }) {
  return <div className="flex items-center gap-2">
    <h2 className="min-w-0 flex-1 text-[17px] font-bold text-foreground">{tr('plans.today.your_goals', 'Your goals')}</h2>
    {onAdd ? <button type="button" onClick={onAdd} disabled={busy} className="inline-flex items-center gap-1 rounded-lg px-1 text-[13px] font-semibold text-muted-foreground hover:text-foreground disabled:opacity-60">
      <Plus size={14} weight="bold" aria-hidden="true" />{busy ? tr('goals.phase_page.starting', 'Starting…') : tr('plans.today.add', 'Add')}
    </button> : null}
  </div>
}

export type PhaseTab = 'goals' | 'resources' | 'tools'

/**
 * Phase tab card: one part of a phase (Goals, Resources, Tools) as a small card on the lower surface with its
 * own progress line and count, or one line ("3 new"). The selected one is subtle: a brand edge, a brand label and a
 * small pointer down into the sheet; the others stay solid.
 */
export function PhaseTabCard({ id, label, selected, progress, line, onSelect, controls }: {
  id: string
  label: string
  selected: boolean
  progress?: { done: number; total: number }
  line?: string
  onSelect: () => void
  /** The panel it shows. */
  controls?: string
}) {
  return <button type="button" role="tab" id={id} aria-selected={selected} aria-controls={controls} tabIndex={selected ? 0 : -1} onClick={onSelect} data-selected={selected || undefined}
    className="relative grid min-w-0 flex-1 content-between gap-3 rounded-2xl border-[1.5px] bg-card p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 sm:p-3.5"
    style={{ borderColor: selected ? PHASE_BRAND : 'transparent', outlineColor: PHASE_BRAND }}>
    <span className="truncate text-[15px] font-semibold leading-[1.25]" style={{ color: selected ? PHASE_BRAND : 'hsl(var(--foreground))' }}>{label}</span>
    {progress ? <span className="flex h-4 items-center gap-2">
      <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-[3px] bg-muted"><span className="block h-full rounded-[3px]" style={{ width: `${Math.max(progress.done ? 8 : 0, share(progress.done, progress.total))}%`, background: PHASE_BRAND }} /></span>
      <span className="shrink-0 text-xs font-semibold text-muted-foreground">{progress.done}/{progress.total}</span>
    </span> : <span className="flex h-4 items-center truncate text-xs font-semibold text-muted-foreground">{line}</span>}
    {selected ? <svg aria-hidden="true" width="14" height="8" viewBox="0 0 14 8" className="absolute -bottom-[10px] left-1/2 -translate-x-1/2" style={{ fill: PHASE_BRAND }}><path d="M1 0h12L7 6z" /></svg> : null}
  </button>
}

/** The three tab cards as one tab list; arrow keys move between them. */
export function PhaseTabs({ tabs, value, onChange, idBase = 'phase-tab' }: {
  tabs: Array<{ key: PhaseTab; label: string; progress?: { done: number; total: number }; line?: string }>
  value: PhaseTab
  onChange: (tab: PhaseTab) => void // eslint-disable-line no-unused-vars
  idBase?: string
}) {
  return <div role="tablist" aria-label={tr('plans.today.parts', 'Parts of this phase')} className="flex w-full gap-2 pb-2.5"
    onKeyDown={(event) => {
      const i = tabs.findIndex((t) => t.key === value)
      const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
      if (!step) return
      event.preventDefault()
      const next = tabs[(i + step + tabs.length) % tabs.length]
      onChange(next.key)
      document.getElementById(`${idBase}-${next.key}`)?.focus()
    }}>
    {tabs.map((tab) => <PhaseTabCard key={tab.key} id={`${idBase}-${tab.key}`} controls={`${idBase}-${tab.key}-panel`} label={tab.label} selected={tab.key === value} progress={tab.progress} line={tab.line} onSelect={() => onChange(tab.key)} />)}
  </div>
}
