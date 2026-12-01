'use client'

import React from 'react'
import { Check, ChevronDown, ChevronRight, ChevronUp, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'

/**
 * D-1 Step item (revised 2026-11-30). A step is one row, the same for one learner or a group (a group adds a
 * progress line), and rows are gathered in a card under who did what and when (CN-35, CN-91). The parts:
 *
 * - StatusDot: where a step stands (done, to review, changes asked for, open);
 * - ActivityLine: one step's row: dot, title, status, its latest line, and for a group done out of total;
 * - StepActivity: rows gathered under one event ("Salah turned in 6 steps · 8:38 AM"), the first few shown;
 * - SystemLine: a dated line of plain text in a step's view ("You approved it · 8:47 AM"), which can open;
 * - ProgressLine: the thin progress line in a thread's header, the only place progress shows (CN-44).
 */

/** Where a step stands, as its status dot shows it. */
export type StepDotState = 'done' | 'review' | 'changes' | 'open'

const DOT: Record<StepDotState, { shell: string; icon?: React.ElementType; label: () => string }> = {
  done: { shell: 'bg-emerald-600 text-white dark:bg-emerald-500', icon: Check, label: () => tr('threads.step.done', 'Done') },
  review: { shell: 'bg-violet-100 text-violet-700 dark:bg-violet-500/25 dark:text-violet-200', icon: Check, label: () => tr('threads.step.to_review_one', 'To review') },
  changes: { shell: 'bg-red-100 text-red-700 dark:bg-red-500/25 dark:text-red-200', icon: X, label: () => tr('threads.step.changes', 'Changes requested') },
  open: { shell: 'bg-muted text-muted-foreground', label: () => tr('threads.step.open', 'Not started') },
}

/** A plan step's status, as its dot shows it. */
export function stepDotState(status: string): StepDotState {
  if (status === 'completed' || status === 'excused' || status === 'done' || status === 'approved') return 'done'
  if (status === 'submitted') return 'review'
  if (status === 'changes_requested' || status === 'changes') return 'changes'
  return 'open'
}

/** A step's status as a small dot: filled with a check when done, a soft check waiting for review, a cross when changes are asked for. */
export function StatusDot({ state, size = 20, className }: { state: StepDotState; size?: number; className?: string }) {
  const item = DOT[state] || DOT.open
  const Icon = item.icon
  return <span aria-hidden="true" data-status-dot={state} style={{ width: size, height: size }} className={cn('flex shrink-0 items-center justify-center rounded-full', item.shell, className)}>
    {Icon ? <Icon size={Math.round(size * 0.55)} strokeWidth={3} /> : <span className="h-1.5 w-1.5 rounded-full bg-current" />}
  </span>
}

export function statusDotLabel(state: StepDotState) {
  return (DOT[state] || DOT.open).label()
}

/** Done, waiting for review and past due, out of a total, as one thin track. */
export interface ProgressCounts { done: number; total: number; toReview?: number; pastDue?: number }

export function progressLabel({ done, total, toReview = 0, pastDue = 0 }: ProgressCounts) {
  return [tr('threads.step.n_of_total_done', '{{done}} of {{total}} done', { done, total }),
    toReview ? tr('threads.step.n_to_review', '{{count}} to review', { count: toReview }) : null,
    pastDue ? tr('threads.step.n_past_due', '{{count}} past due', { count: pastDue }) : null].filter(Boolean).join(', ')
}

export function ProgressTrack({ done, total, toReview = 0, pastDue = 0, className }: ProgressCounts & { className?: string }) {
  const safe = Math.max(total, 1)
  const parts = [
    { key: 'done', value: done, tone: 'bg-emerald-600 dark:bg-emerald-500' },
    { key: 'review', value: toReview, tone: 'bg-violet-600 dark:bg-violet-400' },
    { key: 'due', value: pastDue, tone: 'bg-red-600 dark:bg-red-400' },
  ].filter((item) => item.value > 0)
  return <span role="img" aria-label={progressLabel({ done, total, toReview, pastDue })} className={cn('flex h-[3px] w-full gap-px overflow-hidden rounded-full bg-muted', className)}>
    {parts.map((item) => <span key={item.key} className={cn('h-full rounded-full', item.tone)} style={{ width: `${Math.min(item.value / safe, 1) * 100}%` }} />)}
  </span>
}

export interface ActivityLineProps {
  title: string
  state: StepDotState
  /** On the right: the status ("Approved"). */
  label?: string | null
  /** The step's latest line: a review note, a reply, or for a group who did it last ("Eli M. turned it in"). */
  latest?: string | null
  /** A group step adds done out of total, to review and past due as a progress line. */
  progress?: ProgressCounts | null
  onOpen?: () => void
}

/** One step as one row (D-1): its dot, title, status, latest line and, for a group, a progress line. Opening it narrows the room to the step. */
export function ActivityLine({ title, state, label, latest, progress, onOpen }: ActivityLineProps) {
  const body = <>
    <span className="flex items-center gap-3">
      <StatusDot state={state} />
      <span className="min-w-0 flex-1 truncate text-[15px]">{title}</span>
      {label ? <span className="shrink-0 text-xs text-muted-foreground">{label}</span> : null}
      {onOpen ? <ChevronRight size={16} className="shrink-0 text-muted-foreground" aria-hidden="true" /> : null}
    </span>
    {progress ? <span className="mt-1 flex items-center gap-2 pl-8 text-xs text-muted-foreground">
      <ProgressTrack {...progress} className="w-[88px] shrink-0" />
      <span className="min-w-0 truncate">{[tr('threads.step.n_of_total_done', '{{done}} of {{total}} done', { done: progress.done, total: progress.total }),
        progress.toReview ? tr('threads.step.n_to_review', '{{count}} to review', { count: progress.toReview }) : null,
        progress.pastDue ? tr('threads.step.n_past_due', '{{count}} past due', { count: progress.pastDue }) : null].filter(Boolean).join(' · ')}</span>
    </span> : null}
    {latest ? <span className="ml-8 mt-1.5 block border-l-2 border-border pl-2.5 text-[13px] leading-5 text-muted-foreground">{latest}</span> : null}
  </>
  const shell = 'block w-full rounded-xl px-2.5 py-2.5 text-left'
  return onOpen ? <button type="button" onClick={onOpen} data-activity-line="" aria-label={[title, label || statusDotLabel(state), progress ? progressLabel(progress) : null].filter(Boolean).join(', ')}
    className={cn(shell, 'hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]')}>{body}</button>
    : <div data-activity-line="" className={shell}>{body}</div>
}

/** How many rows a gathered card shows before Show more. */
export const STEP_ACTIVITY_SHOWN = 3

/**
 * D-1 Step item: steps that changed together (one person, one action, the same moment) gathered in one card under who
 * did what and when (CN-35). A long card shows its first few steps and can be expanded and collapsed.
 */
export function StepActivity({ event, time, lines, shown = STEP_ACTIVITY_SHOWN, className }: {
  /** "Salah turned in 6 steps". */
  event: string
  time?: string | null
  lines: Array<ActivityLineProps & { key: string }>
  shown?: number
  className?: string
}) {
  const [open, setOpen] = React.useState(false)
  const id = React.useId()
  const visible = open ? lines : lines.slice(0, shown)
  const hidden = lines.length - visible.length
  return <div className={cn('w-full', className)} data-step-activity="">
    <p className="flex items-baseline gap-2 px-0.5 pb-1.5 text-[13px]"><b className="min-w-0 flex-1 truncate font-bold">{event}</b>{time ? <time className="shrink-0 text-xs text-muted-foreground">{time}</time> : null}</p>
    <div id={id} className="rounded-2xl border border-border bg-card p-1 text-card-foreground">
      {visible.map(({ key, ...line }) => <ActivityLine key={key} {...line} />)}
      {lines.length > shown ? <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-controls={id}
        className="flex w-full items-center gap-1 rounded-xl px-2.5 py-2 pl-[42px] text-left text-[13px] font-semibold hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]">
        {open ? tr('threads.step.show_fewer', 'Show fewer') : tr('threads.step.show_more', 'Show {{count}} more', { count: hidden })}
        {open ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
      </button> : null}
    </div>
  </div>
}

/**
 * A dated line of plain text in a step's view (CN-38, CN-95): "Salah turned it in · 8:38 AM". With children it opens
 * ("Show", "Hide") to more, such as the names behind "6 learners turned it in".
 */
export function SystemLine({ text, time, action, children, defaultOpen = false, className }: {
  text: string
  time?: string | null
  /** A link-like action after the line ("View hand-in"), when it doesn't open children. */
  action?: { label: string; onClick?: () => void; href?: string } | null
  children?: React.ReactNode
  defaultOpen?: boolean
  className?: string
}) {
  const [open, setOpen] = React.useState(defaultOpen)
  const id = React.useId()
  const actionClass = 'inline-flex items-center gap-0.5 rounded font-semibold text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]'
  return <div className={cn('w-full', className)} data-system-line="">
    <p className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 px-2 text-center text-xs text-muted-foreground">
      <span>{[text, time].filter(Boolean).join(' · ')}</span>
      {children ? <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-controls={id} className={actionClass}>
        {open ? tr('threads.step.hide', 'Hide') : tr('threads.step.show', 'Show')}{open ? <ChevronUp size={13} aria-hidden="true" /> : <ChevronDown size={13} aria-hidden="true" />}
      </button> : action ? action.href ? <a href={action.href} className={actionClass}>{action.label}</a>
        : <button type="button" onClick={action.onClick} className={actionClass}>{action.label}</button> : null}
    </p>
    {children && open ? <div id={id} className="mt-2">{children}</div> : null}
  </div>
}

/** The thin progress line under a thread's header (CN-44): what it counts, the numbers, and one track. */
export function ProgressLine({ label, detail, className, ...counts }: ProgressCounts & {
  /** "Plan progress", "This step · 12 of 30 done". */
  label: string
  /** On the right: "12 of 16 steps", "6 to review · 3 past due". */
  detail?: string | null
  className?: string
}) {
  return <div className={cn('px-4 pb-2', className)} data-progress-line="">
    <p className="flex items-baseline justify-between gap-2 text-xs"><span className="min-w-0 truncate font-medium">{label}</span>{detail ? <span className="shrink-0 text-muted-foreground">{detail}</span> : null}</p>
    <ProgressTrack {...counts} className="mt-1" />
  </div>
}

