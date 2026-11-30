'use client'

import React from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import toast from 'react-hot-toast'
import { ClipboardList, Building2, UserRound } from 'lucide-react'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { Button } from '@components/ui/button'
import EditSheet from '@components/Goals/edit/EditSheet'
import { PersonAvatar } from '@components/Goals/share/PersonAvatar'
import { planThreadApi, planThreadKeys, type PlanThread, type TeamAccess, type TeamAccessRow, type TeamLevel } from '@services/connect/planThread'

const LEVELS: Array<{ key: TeamLevel; label: () => string }> = [
  { key: 'off', label: () => tr('threads.info.level_off', 'Off') },
  { key: 'view', label: () => tr('threads.info.level_view', 'View') },
  { key: 'comment', label: () => tr('threads.info.level_comment', 'Comment') },
]

/** The plan's progress as a bar: done, waiting on review, sent back, the rest. */
function ProgressBar({ thread }: { thread: PlanThread }) {
  const steps = thread.steps
  const tone = (status: string) => status === 'completed' || status === 'excused' ? 'bg-emerald-600 dark:bg-emerald-500' : status === 'submitted' ? 'bg-violet-600 dark:bg-violet-400' : status === 'changes_requested' ? 'bg-red-600 dark:bg-red-400' : 'bg-muted'
  const review = steps.filter((step) => step.status === 'submitted').length
  const back = steps.filter((step) => step.status === 'changes_requested').length
  const next = steps.find((step) => !['completed', 'excused', 'submitted'].includes(step.status))
  const line = [review ? tr('threads.info.awaiting', '{{count}} awaiting review', { count: review }) : null, back ? tr('threads.info.sent_back', '{{count}} sent back', { count: back }) : null,
    next ? tr('threads.info.next', 'next: {{title}}', { title: next.title }) : null].filter(Boolean).join(' · ')
  return <div className="rounded-2xl border border-border bg-card p-4">
    <div className="flex items-baseline justify-between gap-2"><h3 className="text-sm font-bold">{tr('threads.info.progress', 'Progress')}</h3>
      <span className="text-xs text-muted-foreground">{tr('threads.info.done_of', '{{done}} of {{total}} done', { done: thread.progress.done, total: thread.progress.total })}</span></div>
    <div className="mt-2.5 flex gap-1" role="img" aria-label={tr('threads.info.done_of', '{{done}} of {{total}} done', { done: thread.progress.done, total: thread.progress.total })}>
      {steps.map((step) => <span key={step.step_uuid} className={cn('h-1.5 flex-1 rounded-full', tone(step.status))} />)}
    </div>
    {line ? <p className="mt-2 text-xs text-muted-foreground">{line}</p> : null}
  </div>
}

/**
 * Thread info for a plan (CN-41): its progress, basic info, a way to the plan page and the people in
 * each room. The learner also sets, for each person on their team, this plan's access and asks to add
 * them to the Main thread (CN-42, CN-53).
 */
export default function PlanThreadInfo({ open, onOpenChange, thread, token, planHref, viewerId, onSearch, onChanged }: {
  open: boolean
  onOpenChange: (open: boolean) => void // eslint-disable-line no-unused-vars
  thread: PlanThread
  token?: string
  planHref?: string
  viewerId?: number
  onSearch: () => void
  onChanged: () => void
}) {
  const { data: team, mutate } = useSWR<TeamAccess>(open && thread.team_options && token ? planThreadKeys.team(thread.goal_uuid) : null, () => planThreadApi.team(thread.goal_uuid, token))
  const [busy, setBusy] = React.useState<string | null>(null)
  const act = async (key: string, call: () => Promise<unknown>) => {
    setBusy(key)
    try { await call(); await mutate(); onChanged() } catch (err: any) { toast.error(err?.message || tr('threads.info.failed', 'That didn’t go through')) } finally { setBusy(null) }
  }
  const from = thread.org ? tr('threads.info.plan_from', 'Plan from {{org}}', { org: thread.org.name }) : thread.mine ? tr('threads.info.your_plan', 'Your plan') : tr('threads.info.plan_of', '{{name}}’s plan', { name: thread.learner?.name || '' })
  return <EditSheet open={open} onOpenChange={onOpenChange} color="" title={tr('threads.info.title', 'Thread info')}>
    <div className="flex flex-col items-center text-center">
      <span className="grid h-14 w-14 place-items-center rounded-2xl bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"><ClipboardList size={26} aria-hidden="true" /></span>
      <h2 className="mt-2 text-xl font-bold">{thread.title}</h2>
      <p className="text-sm text-muted-foreground">{from}</p>
      <div className="mt-3 flex gap-2">
        {planHref ? <Button asChild size="sm"><Link href={planHref}>{tr('threads.info.open_plan', 'Open plan')}</Link></Button> : null}
        <Button type="button" size="sm" variant="outline" onClick={onSearch}>{tr('threads.info.search', 'Search')}</Button>
      </div>
    </div>
    <ProgressBar thread={thread} />
    <ul className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 text-sm">
      {thread.org ? <li className="flex items-center gap-3"><Building2 size={16} className="text-muted-foreground" aria-hidden="true" /><span>{thread.org.name}</span></li> : null}
      {thread.learner && !thread.mine ? <li className="flex items-center gap-3"><UserRound size={16} className="text-muted-foreground" aria-hidden="true" /><span>{tr('threads.info.learner_is', '{{name}}’s plan', { name: thread.learner.name })}</span></li> : null}
    </ul>
    {thread.rooms.map((room) => <section key={room.key} aria-label={room.name}>
      <h3 className="mb-1.5 text-sm font-bold">{tr('threads.info.room_people', '{{room}} · {{count}} people', { room: room.name, count: room.people.length })}</h3>
      <ul className="flex flex-col gap-0.5 rounded-2xl border border-border bg-card p-2">
        {room.people.map((person) => <li key={person.id} className="flex items-center gap-3 rounded-xl px-2 py-1.5">
          <PersonAvatar user={person as any} size="sm" />
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{person.id === viewerId ? tr('threads.info.you', 'You') : person.name}</span>
        </li>)}
      </ul>
    </section>)}
    {thread.team_options ? <section aria-label={tr('threads.info.team', 'Your team on this plan')}>
      <h3 className="mb-0.5 text-sm font-bold">{tr('threads.info.team', 'Your team on this plan')}</h3>
      <p className="mb-2 text-xs text-muted-foreground">{tr('threads.info.team_line', 'Who on your team sees this plan and talks with you in My team. Turning it off takes effect at once.')}</p>
      {!team ? <div className="h-14 animate-pulse rounded-2xl bg-muted" /> : !team.people.length ? <p className="rounded-2xl border border-dashed border-border p-4 text-sm text-muted-foreground">{tr('threads.info.no_team', 'Nobody on your team yet. Invite people from Your team in Connect.')}</p>
        : <ul className="flex flex-col gap-2">{team.people.map((row) => <TeamRow key={row.user.user_uuid} row={row} thread={thread} busy={busy}
          onLevel={(level) => act(`level:${row.user.user_uuid}`, () => planThreadApi.setTeam(thread.goal_uuid, row.user.user_uuid!, level, token))}
          onAsk={() => act(`ask:${row.user.user_uuid}`, () => planThreadApi.askForMain(thread.goal_uuid, row.user.user_uuid!, token))} />)}</ul>}
    </section> : null}
  </EditSheet>
}

function TeamRow({ row, thread, busy, onLevel, onAsk }: { row: TeamAccessRow; thread: PlanThread; busy: string | null; onLevel: (level: TeamLevel) => void; onAsk: () => void }) { // eslint-disable-line no-unused-vars
  const org = thread.org?.name || tr('threads.info.staff', 'staff')
  const request = row.main_request
  return <li className="rounded-2xl border border-border bg-card p-3">
    <div className="flex items-center gap-3">
      <PersonAvatar user={row.user as any} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{row.user.name}</span>
        <span className="block truncate text-xs text-muted-foreground">{row.in_main ? tr('threads.info.in_main', 'In the main thread too') : row.level === 'off' ? tr('threads.info.no_access', 'Doesn’t see this plan') : row.level === 'view' ? tr('threads.info.sees', 'Sees this plan') : tr('threads.info.comments', 'Sees and talks about this plan')}</span>
      </span>
    </div>
    <div className="mt-2.5 grid grid-cols-3 gap-1 rounded-xl bg-muted p-1" role="radiogroup" aria-label={tr('threads.info.access_for', 'Access for {{name}}', { name: row.user.name })}>
      {LEVELS.map((level) => <button key={level.key} type="button" role="radio" aria-checked={row.level === level.key} disabled={busy !== null} onClick={() => row.level !== level.key && onLevel(level.key)}
        className={cn('h-8 rounded-lg text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]', row.level === level.key ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}>{level.label()}</button>)}
    </div>
    {thread.external && row.level !== 'off' && !row.in_main ? request ? <p className="mt-2 text-xs text-muted-foreground">{request.status === 'asked' ? tr('threads.info.waiting_helper', 'Waiting for {{name}} to accept, then {{org}} approves.', { name: row.user.name, org }) : tr('threads.info.waiting_org', 'Waiting for {{org}} to approve.', { org })}</p>
      : <button type="button" onClick={onAsk} disabled={busy !== null} className="mt-2.5 w-full rounded-xl border border-border px-3 py-2 text-left hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]">
        <span className="block text-sm font-semibold">{tr('threads.info.ask_main', 'Ask to add {{name}} to the main thread', { name: row.user.name })}</span>
        <span className="block text-xs text-muted-foreground">{tr('threads.info.ask_main_line', '{{name}} accepts first, then {{org}} approves. They’d see what you and staff say there from then on.', { name: row.user.name, org })}</span>
      </button> : null}
  </li>
}
