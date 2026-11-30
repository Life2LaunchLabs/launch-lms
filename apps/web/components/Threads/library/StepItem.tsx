'use client'

import React from 'react'
import { Check, ChevronRight, CircleDashed, Clock3, Undo2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'

/** Where a step stands, as a step item shows it. */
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
 * D-1 Step item: a step's messages in a room, shown as one item (CN-35). The learner variant shows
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
