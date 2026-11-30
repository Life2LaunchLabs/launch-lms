'use client'

import React from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { ArrowUpRight, Check, ChevronDown, CircleHelp, ClipboardCheck, Clock, Lock, MessagesSquare, UserPlus } from 'lucide-react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@components/ui/dropdown-menu'
import { tr } from '@/lib/tr'
import EditSheet from '@components/Goals/edit/EditSheet'
import { PersonAvatar } from '@components/Goals/share/PersonAvatar'
import { StepActivity, SystemLine } from '@components/Threads/library/StepItem'
import { StepBody } from '@components/Assignments/page/StepCard'
import { PastDueCard } from '@components/Threads/ThreadCards'
import type { PersonSummary } from '@services/goals/types'
import { groupFeed, groupLineText, opensToNames, timeRange } from './groupFeed'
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

/** Past-due learners by step key, from the group thread's past-due lines. */
function pastDueByStep(thread: GroupThread): Record<string, number> {
  const out: Record<string, number> = {}
  for (const line of thread.past_due || []) if (line.step_key) out[line.step_key] = (line.learners || []).length || 1
  return out
}

/** CN-91, CN-95: the progress line at the top: the whole group's on the plan, or the open step's. */
export function groupProgress(detail: AssignmentDetail | null | undefined, thread: GroupThread, stepKey: string | null) {
  if (!detail) return null
  const steps = stepsOf(detail)
  const learners = detail.learner_count
  const ended = detail.status === 'ended'
  const late = pastDueByStep(thread)
  const review = (step: AssignmentStep) => thread.to_review?.[step.key] ?? step.counts.review
  const behind = (step: AssignmentStep) => ended ? 0 : late[step.key] ?? step.counts.behind
  const extra = (toReview: number, pastDue: number) => [toReview ? tr('threads.group.n_to_review', '{{count}} to review', { count: toReview }) : null,
    pastDue ? tr('threads.group.n_past_due', '{{count}} past due', { count: pastDue }) : null].filter(Boolean).join(' · ') || null
  if (stepKey) {
    const step = steps.find((item) => item.key === stepKey)
    if (!step) return null
    return { label: tr('threads.group.this_step', 'This step · {{done}} of {{total}} done', { done: step.counts.done, total: learners }), detail: extra(review(step), behind(step)),
      done: step.counts.done, total: learners, toReview: review(step), pastDue: behind(step) }
  }
  const total = steps.length * learners
  if (!total) return null
  const done = steps.reduce((sum, step) => sum + step.counts.done, 0)
  const toReview = steps.reduce((sum, step) => sum + review(step), 0)
  const pastDue = steps.reduce((sum, step) => sum + behind(step), 0)
  return { label: tr('threads.group.plan_progress', 'Plan progress · {{percent}}% of steps done', { percent: Math.round((done / total) * 100) }), detail: extra(toReview, pastDue), done, total, toReview, pastDue }
}

/** CN-91: the group thread's feed on an assignment: each step once, at its newest activity, with the group's numbers. */
export function groupThreadFeed({ detail, cohort, thread, meId, onOpen }: {
  detail?: AssignmentDetail | null
  cohort?: CohortChat | null
  thread: GroupThread
  meId?: number
  onOpen: (stepKey: string) => void // eslint-disable-line no-unused-vars
}): Array<{ key: string; at: string; node: React.ReactNode }> {
  if (!detail) return []
  return groupFeed({ steps: stepsOf(detail), total: detail.learner_count, ended: detail.status === 'ended', toReview: thread.to_review || {}, pastDue: pastDueByStep(thread),
    latest: cohort?.latest || {}, activity: thread.step_activity || {}, meId, onOpen })
    .map((item) => ({ key: item.key, at: item.at, node: <div className="my-1" data-group-step={item.lines[0]?.key}><StepActivity event={item.event} time={clock(item.at)} lines={item.lines} /></div> }))
}

const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })

/**
 * CN-95: one group step: what learners read and Try it, when it was assigned, its updates as dated lines that give a
 * count and open to the names (or name a few), and who's past due with a way to message each. Questions and replies
 * are the thread's own messages on the step.
 */
export function groupStepView({ stepKey, detail, thread, orgId, orgslug, token, meId, onPerson }: {
  stepKey: string
  detail?: AssignmentDetail | null
  thread: GroupThread
  orgId: number
  orgslug: string
  token?: string
  meId?: number
  onPerson: (person: PersonSummary) => void // eslint-disable-line no-unused-vars
}): Array<{ key: string; at: string; node: React.ReactNode }> {
  const step = stepsOf(detail).find((item) => item.key === stepKey)
  if (!detail || !step) return []
  const items: Array<{ key: string; at: string; node: React.ReactNode }> = []
  items.push({ key: `about:${step.key}`, at: '0000', node: <div className="mx-auto w-full max-w-[46rem] rounded-2xl border border-border bg-card px-4 pb-4 [&>div]:mt-0 [&>div]:border-t-0">
    <StepBody step={step} ctx={{ detail, orgId, orgslug, token }} /></div> })
  const due = shortDate(step.due_date)
  items.push({ key: `assigned:${step.key}`, at: detail.creation_date, node: <SystemLine text={[tr('threads.group.assigned', 'Assigned to {{count}} learners', { count: detail.learner_count }),
    due ? tr('threads.group.due_lower', 'due {{date}}', { date: due }) : null].filter(Boolean).join(' · ')} time={shortDate(detail.creation_date)} /> })
  for (const [index, line] of (thread.step_activity?.[step.key] || []).entries()) {
    items.push({ key: `line:${step.key}:${index}`, at: line.last_at, node: <SystemLine text={groupLineText(line, meId)} time={timeRange(line.first_at, line.last_at)}>
      {opensToNames(line) ? <ul className="mx-auto flex w-full max-w-sm flex-col divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
        {line.learners.map((person) => <li key={person.id} className="flex items-center gap-2.5 px-3 py-2">
          <PersonAvatar user={person as any} size="xs" /><span className="min-w-0 flex-1 truncate text-sm">{person.name}</span>
          <button type="button" onClick={() => onPerson(person)} className="rounded text-xs font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]">{tr('threads.group.open', 'Open')}</button>
        </li>)}
      </ul> : null}
    </SystemLine> })
  }
  for (const line of (thread.past_due || []).filter((item) => item.step_key === step.key)) {
    items.push({ key: `due:${step.key}`, at: `${line.due_date || ''}T23:59:00`, node: <PastDueCard line={line} orgId={orgId} token={token} onPerson={onPerson} /> })
  }
  return items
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

/** The room on a group's assignment thread: the Main thread everyone reads, or Staff only (CN-98). Replaces the filters. */
export function GroupRoomChip({ room, onRoom }: { room: 'all' | 'staff'; onRoom: (room: 'all' | 'staff') => void }) { // eslint-disable-line no-unused-vars
  const label = room === 'staff' ? tr('threads.group.staff_only', 'Staff only') : tr('threads.group.main_thread', 'Main thread')
  const Icon = room === 'staff' ? Lock : MessagesSquare
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <button type="button" aria-label={tr('threads.group.room_is', 'Room: {{room}}', { room: label })} className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)] ${room === 'staff' ? 'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200' : 'bg-muted text-foreground'}`}>
        <Icon size={15} aria-hidden="true" />{label}<ChevronDown size={14} aria-hidden="true" />
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start" className="w-64">
      <DropdownMenuItem onSelect={() => onRoom('all')} className="items-start"><MessagesSquare className="mt-0.5" /><span className="flex-1"><span className="block">{tr('threads.group.main_thread', 'Main thread')}</span>
        <span className="block text-xs text-muted-foreground">{tr('threads.group.main_hint', 'The group and staff')}</span></span>{room === 'all' ? <Check /> : null}</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => onRoom('staff')} className="items-start"><Lock className="mt-0.5" /><span className="flex-1"><span className="block">{tr('threads.group.staff_only', 'Staff only')}</span>
        <span className="block text-xs text-muted-foreground">{tr('threads.group.staff_hint', 'Learners never see it')}</span></span>{room === 'staff' ? <Check /> : null}</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
}
