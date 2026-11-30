'use client'

import React from 'react'
import { Check, ChevronDown, ChevronRight, ChevronUp, CircleDashed, Clock3, Undo2, X } from 'lucide-react'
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
  /** On the right: the status ("Approved"), or for a group "26 of 30" or "4 to review". */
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
        progress.pastDue ? tr('threads.step.n_past_due', '{{count}} past due', { count: progress.pastDue }) : null].filter(Boolean).join(' · ')}</span>
    </span> : null}
    {latest ? <span className="ml-8 mt-1.5 block border-l-2 border-border pl-2.5 text-[13px] leading-5 text-muted-foreground">{latest}</span> : null}
  </>
  const shell = 'block w-full rounded-xl px-2.5 py-2.5 text-left'
  return onOpen ? <button type="button" onClick={onOpen} data-activity-line="" aria-label={`${title}, ${label || statusDotLabel(state)}`}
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

/** Replaced by StatusDot. */
export type StepItemStatus = 'open' | 'active' | 'submitted' | 'changes' | 'done'

const STATUS: Record<StepItemStatus, { label: () => string; ring: string; icon?: React.ElementType }> = {
  open: { label: () => tr('threads.step.open', 'Not started'), ring: 'border-muted-foreground/50 text-muted-foreground' },
  active: { label: () => tr('threads.step.active', 'In progress'), ring: 'border-violet-600 text-violet-600 dark:border-violet-400 dark:text-violet-300', icon: CircleDashed },
  submitted: { label: () => tr('threads.step.submitted', 'Awaiting review'), ring: 'border-violet-600 text-violet-600 dark:border-violet-400 dark:text-violet-300', icon: Clock3 },
  changes: { label: () => tr('threads.step.changes', 'Changes requested'), ring: 'border-red-600 text-red-600 dark:border-red-400 dark:text-red-300', icon: Undo2 },
  done: { label: () => tr('threads.step.done', 'Done'), ring: 'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500', icon: Check },
}

/** A step's status as a small ring: empty when not started, filled with a check when done. */
export function StepStatusMark({ status }: { status: StepItemStatus }) {
  const item = STATUS[status] || STATUS.open
  const Icon = item.icon
  return <span aria-hidden="true" className={cn('flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2', item.ring)}>
    {Icon && status !== 'open' && status !== 'active' ? <Icon size={10} strokeWidth={3} /> : null}
  </span>
}

export function stepStatusLabel(status: StepItemStatus) {
  return (STATUS[status] || STATUS.open).label()
}

type Latest = { who?: string | null; initials?: string | null; text: string } | null | undefined

function LatestLine({ latest }: { latest: Latest }) {
  if (!latest) return null
  const initials = latest.initials || String(latest.who || '').split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join('').toUpperCase()
  return <span className="mt-2.5 flex min-w-0 items-center gap-2 rounded-xl bg-muted/70 px-2.5 py-2">
    {initials ? <span aria-hidden="true" className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-100 text-[8px] font-black text-blue-800 dark:bg-blue-500/20 dark:text-blue-200">{initials}</span> : null}
    <span className="min-w-0 flex-1 truncate text-[13px] leading-5">{latest.who ? <span className="font-semibold">{latest.who}: </span> : null}{latest.text}</span>
  </span>
}

function count(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`
}

export interface LearnerStepItemProps {
  variant?: 'learner'
  title: string
  status: StepItemStatus
  /** Messages about this step in the room. */
  messages: number
  /** Ones the viewer hasn't read. */
  unread?: number
  latest?: Latest
  onOpen?: () => void
  className?: string
}

export interface GroupStepItemProps {
  variant: 'group'
  title: string
  /** "Due Dec 5". */
  due?: string | null
  messages: number
  done: number
  total: number
  toReview: number
  pastDue: number
  questions?: number
  latest?: Latest
  onOpen?: () => void
  onReview?: () => void
  className?: string
}

export type StepItemProps = LearnerStepItemProps | GroupStepItemProps

/**
 * The first step item (D-1 before its 2026-11-30 revision), kept until the plan and group threads use StepActivity.
 * A step's messages in a room, shown as one item. The learner variant shows
 * the step's status, how many messages and the latest line; the group variant (CN-91) shows done
 * out of total, a progress bar, hand-ins to review, questions and past due. Opening it narrows the
 * room to that step.
 */
export function StepItem(props: StepItemProps) {
  return props.variant === 'group' ? <GroupStepItem {...props} /> : <LearnerStepItem {...props} />
}

function LearnerStepItem({ title, status, messages, unread = 0, latest, onOpen, className }: LearnerStepItemProps) {
  const label = stepStatusLabel(status)
  return <div className={cn('w-full rounded-2xl border border-border bg-card p-3.5 text-card-foreground', className)} data-step-item="learner">
    <div className="flex items-center gap-2.5">
      <StepStatusMark status={status} />
      <span className="min-w-0 flex-1 truncate text-[15px] font-bold">{title}</span>
      {unread > 0 ? <span className="shrink-0 rounded-full bg-blue-600 px-2 py-0.5 text-[11px] font-bold text-white dark:bg-blue-500">{tr('threads.step.new', '{{count}} new', { count: unread })}</span> : null}
    </div>
    <p className="mt-1 text-xs text-muted-foreground">{tr('threads.step.kind', 'Step')} · {count(messages, tr('threads.step.message', 'message'), tr('threads.step.messages', 'messages'))} · {label}</p>
    <LatestLine latest={latest} />
    {onOpen ? <button type="button" onClick={onOpen} className="mt-2.5 inline-flex items-center gap-0.5 rounded-md text-[13px] font-semibold text-blue-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)] dark:text-blue-300" aria-label={`${tr('threads.step.open_whole', 'Open the whole step')}: ${title}`}>
      {tr('threads.step.open_whole', 'Open the whole step')}<ChevronRight size={14} />
    </button> : null}
  </div>
}

function GroupStepItem({ title, due, messages, done, total, toReview, pastDue, questions = 0, latest, onOpen, onReview, className }: GroupStepItemProps) {
  const safe = Math.max(total, 1)
  const segments = [
    { value: done, tone: 'bg-emerald-600 dark:bg-emerald-500', label: tr('threads.step.done_label', 'done') },
    { value: toReview, tone: 'bg-violet-600 dark:bg-violet-400', label: tr('threads.step.to_review', 'to review') },
    { value: pastDue, tone: 'bg-red-600 dark:bg-red-400', label: tr('threads.step.past_due', 'past due') },
  ]
  const rest = Math.max(total - done - toReview - pastDue, 0)
  return <div className={cn('w-full rounded-2xl border border-border bg-card p-4 text-card-foreground', className)} data-step-item="group">
    <button type="button" onClick={onOpen} disabled={!onOpen} className="block w-full rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)] disabled:cursor-default">
      <span className="flex items-start gap-3">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base font-bold">{title}</span>
          <span className="block text-xs text-muted-foreground">{[due, count(messages, tr('threads.step.message', 'message'), tr('threads.step.messages', 'messages'))].filter(Boolean).join(' · ')}</span>
        </span>
        <span className="shrink-0 text-right"><span className="text-base font-black">{done}</span><span className="text-xs text-muted-foreground"> /{total}</span></span>
      </span>
      <span role="img" aria-label={`${done} ${tr('threads.step.of', 'of')} ${total} ${tr('threads.step.done_label', 'done')}, ${toReview} ${tr('threads.step.to_review', 'to review')}, ${pastDue} ${tr('threads.step.past_due', 'past due')}`} className="mt-3 flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full">
        {segments.filter((item) => item.value > 0).map((item) => <span key={item.label} className={cn('h-full rounded-full', item.tone)} style={{ width: `${(item.value / safe) * 100}%` }} />)}
        {rest > 0 ? <span className="h-full flex-1 rounded-full bg-muted" /> : null}
      </span>
    </button>
    <div className="mt-3 flex flex-wrap items-center gap-2">
      {toReview > 0 ? <button type="button" onClick={onReview || onOpen} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-violet-700 px-3 text-[13px] font-bold text-white hover:bg-violet-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 dark:bg-violet-500 dark:hover:bg-violet-400">
        <Check size={14} strokeWidth={3} />{tr('threads.step.review', 'Review')} {toReview}
      </button> : null}
      {pastDue > 0 ? <span className="inline-flex h-8 items-center rounded-full bg-red-50 px-3 text-[13px] font-semibold text-red-700 dark:bg-red-500/15 dark:text-red-300">{pastDue} {tr('threads.step.past_due', 'past due')}</span> : null}
      {questions > 0 ? <span className="inline-flex h-8 items-center rounded-full bg-amber-50 px-3 text-[13px] font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-200">{count(questions, tr('threads.step.question', 'question'), tr('threads.step.questions', 'questions'))}</span> : null}
    </div>
    <LatestLine latest={latest} />
  </div>
}

export default StepItem
