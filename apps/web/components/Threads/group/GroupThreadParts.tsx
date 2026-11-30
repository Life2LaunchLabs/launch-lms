'use client'

import React from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { ArrowUpRight, CircleHelp, ClipboardCheck, Clock, UserPlus } from 'lucide-react'
import { tr } from '@/lib/tr'
import EditSheet from '@components/Goals/edit/EditSheet'
import { PersonAvatar } from '@components/Goals/share/PersonAvatar'
import { StepItem } from '@components/Threads/library/StepItem'
import { getUriWithOrg, routePaths } from '@services/config/config'
import { assignmentApi, assignmentKeys, type AssignmentDetail, type AssignmentStep } from '@services/assignments/assignments'
import type { CohortChat } from '@services/connect/connect'
import type { GroupThread } from '@services/school/threads'
import { personLabel } from '@services/assignments/status'

/** The open assignment's steps with where its learners stand (the assignment page's numbers). */
export function useAssignmentDetail(orgId: number, assignmentUuid: string | null, token?: string) {
  return useSWR(token && assignmentUuid ? assignmentKeys.detail(orgId, assignmentUuid) : null, () => assignmentApi.detail(orgId, assignmentUuid as string, token), { refreshInterval: 30_000 })
}

const stepsOf = (detail?: AssignmentDetail | null): AssignmentStep[] => (detail?.stages || []).flatMap((stage) => stage.steps)

const shortDate = (value?: string | null) => value ? new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : null

/**
 * CN-91: each step of the open assignment as one item in the group thread, placed by its latest line: done out of total,
 * a progress bar, hand-ins to review, open questions, past due and the latest line. Opening it opens the group step.
 */
export function groupStepItems({ detail, cohort, thread, onOpen, onReview }: {
  detail?: AssignmentDetail | null
  cohort?: CohortChat | null
  thread: GroupThread
  onOpen: (stepKey: string) => void // eslint-disable-line no-unused-vars
  onReview: (stepKey: string) => void // eslint-disable-line no-unused-vars
}): Array<{ key: string; at: string; node: React.ReactNode }> {
  if (!detail) return []
  const total = detail.learner_count
  const ended = detail.status === 'ended'
  return stepsOf(detail).map((step, index) => {
    const latest = cohort?.latest?.[step.key]
    const questions = (thread.asked || []).find((item) => item.step_key === step.key)?.learners.length ?? step.questions ?? 0
    const due = shortDate(step.due_date)
    // Steps nobody has talked about yet sit first, in plan order.
    const at = latest?.at || `0000-00-00T00:00:${String(index).padStart(2, '0')}`
    return { key: `step:${step.key}`, at, node: <div data-group-step={step.key}><StepItem variant="group" title={step.title} due={due ? tr('threads.group.due', 'Due {{date}}', { date: due }) : null}
      messages={cohort?.counts[step.key] || 0} done={step.counts.done} total={total} toReview={thread.to_review?.[step.key] ?? step.counts.review}
      pastDue={ended ? 0 : (step.who.behind || []).length} questions={questions} latest={latest ? { who: latest.who, text: latest.text } : null}
      onOpen={() => onOpen(step.key)} onReview={() => onReview(step.key)} /></div> }
  })
}

function Need({ icon: Icon, count, label }: { icon: React.ElementType; count: number; label: string }) {
  return <li className="flex items-center gap-2.5 py-1.5 text-sm">
    <span className="grid h-8 w-8 place-items-center rounded-lg bg-muted"><Icon size={16} aria-hidden="true" /></span>
    <b className="min-w-[22px] text-lg font-extrabold tabular-nums">{count}</b><span className="flex-1">{label}</span>
  </li>
}

/** CN-94: thread info for a group thread: progress, Needs you, people and the assignment page. */
export function GroupThreadInfo({ open, onOpenChange, thread, detail, orgslug, meId }: {
  open: boolean
  onOpenChange: (open: boolean) => void // eslint-disable-line no-unused-vars
  thread: GroupThread
  detail?: AssignmentDetail | null
  orgslug: string
  meId?: number
}) {
  const steps = stepsOf(detail)
  const learners = detail?.learner_count ?? thread.group.learner_count
  const slots = Math.max(steps.length * learners, 1)
  const done = steps.reduce((sum, step) => sum + step.counts.done, 0)
  const review = steps.reduce((sum, step) => sum + step.counts.review, 0)
  const behind = steps.reduce((sum, step) => sum + step.counts.behind, 0)
  const learnersDone = detail ? Object.keys(detail.people).filter((id) => steps.every((step) => (step.who.done || []).includes(Number(id)))).length : 0
  const counts = thread.counts
  const plan = thread.plans.find((item) => item.assignment_uuid === thread.focus)
  const people = Object.values(detail?.people || {}).map((person) => ({ ...person, name: personLabel(person) }))
  return <EditSheet open={open} onOpenChange={onOpenChange} color="" title={tr('threads.info.title', 'Thread info')} description={plan ? `${plan.title} · ${thread.group.name}` : thread.group.name}>
    <div className="flex flex-col gap-4">
      {thread.focus ? <section className="rounded-2xl border border-border bg-card p-4">
        <div className="flex items-baseline justify-between gap-2"><h3 className="text-sm font-bold">{tr('threads.info.progress', 'Progress')}</h3>
          <span className="text-xs text-muted-foreground">{tr('threads.group.learners_done', '{{done}} of {{total}} finished', { done: learnersDone, total: learners })}</span></div>
        <div className="mt-2.5 flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={tr('threads.group.steps_done', '{{done}} of {{total}} steps done across the group', { done, total: slots })}>
          {done ? <span className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500" style={{ width: `${(done / slots) * 100}%` }} /> : null}
          {review ? <span className="h-full rounded-full bg-violet-600 dark:bg-violet-400" style={{ width: `${(review / slots) * 100}%` }} /> : null}
          {behind ? <span className="h-full rounded-full bg-red-600 dark:bg-red-400" style={{ width: `${(behind / slots) * 100}%` }} /> : null}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{tr('threads.group.steps_done', '{{done}} of {{total}} steps done across the group', { done, total: slots })}</p>
      </section> : null}
      <section className="rounded-2xl bg-brand-soft p-4">
        <h3 className="text-sm font-bold">{tr('threads.info.needs_you', 'Needs you')}</h3>
        {counts.review + counts.questions + counts.past_due + counts.requests ? <ul className="mt-1">
          {counts.review ? <Need icon={ClipboardCheck} count={counts.review} label={tr('threads.info.to_review', 'to review')} /> : null}
          {counts.questions ? <Need icon={CircleHelp} count={counts.questions} label={counts.questions === 1 ? tr('threads.info.question', 'question') : tr('threads.info.questions', 'questions')} /> : null}
          {counts.past_due ? <Need icon={Clock} count={counts.past_due} label={tr('threads.info.past_due', 'past due')} /> : null}
          {counts.requests ? <Need icon={UserPlus} count={counts.requests} label={counts.requests === 1 ? tr('threads.info.helper', 'helper to approve') : tr('threads.info.helpers', 'helpers to approve')} /> : null}
        </ul> : <p className="mt-1.5 text-sm text-muted-foreground">{tr('threads.info.nothing', 'Nothing right now.')}</p>}
      </section>
      <section>
        <h3 className="mb-2 text-sm font-bold">{tr('threads.info.people', 'People')}</h3>
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {thread.with.map((person) => <li key={`staff:${person.id}`} className="flex items-center gap-3 px-3.5 py-2.5">
            <PersonAvatar user={person as any} size="sm" /><span className="min-w-0 flex-1 truncate text-sm font-semibold">{person.id === meId ? tr('threads.info.you', 'You') : person.name}</span>
            <span className="text-xs text-muted-foreground">{tr('threads.info.staff', 'Staff')}</span></li>)}
          {people.map((person) => <li key={`learner:${person.id}`} className="flex items-center gap-3 px-3.5 py-2.5">
            <PersonAvatar user={person as any} size="sm" /><span className="min-w-0 flex-1 truncate text-sm font-semibold">{person.name}</span></li>)}
          {!people.length ? <li className="px-3.5 py-2.5 text-sm text-muted-foreground">{tr('threads.group.learner_count', '{{count}} learners', { count: thread.group.learner_count })}</li> : null}
        </ul>
      </section>
      {thread.focus ? <Link href={getUriWithOrg(orgslug, routePaths.org.admin.planAssignment(thread.focus))}
        className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-card px-4 py-3 text-sm font-semibold hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]">
        {tr('threads.group.open_assignment', 'Open the assignment page')}<ArrowUpRight size={16} aria-hidden="true" />
      </Link> : null}
    </div>
  </EditSheet>
}
