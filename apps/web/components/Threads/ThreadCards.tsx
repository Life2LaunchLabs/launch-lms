'use client'

import React from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { BellRing, Check, ClipboardCheck, Clock, DoorOpen, Hand, MessageCircleQuestion, Route } from 'lucide-react'
import { cn } from '@/lib/utils'
import { PersonAvatar } from '@components/Goals/share/PersonAvatar'
import { reviewHref } from '@components/Goals/admin/live/ui'
import { routePaths } from '@services/config/config'
import { goalAdminApi } from '@services/goals/admin'
import { peopleApi } from '@services/school/people'
import { planJoiningApi, type JoinRequest } from '@services/goals/planJoining'
import { joinRequestsApi, type OrgJoinRequest } from '@services/organizations/joinRequests'
import { shortDate } from '@services/assignments/status'
import type { PersonSummary } from '@services/goals/types'
import type { AskedItem, PastDueItem, ReviewItem, ThreadRequest } from '@services/school/threads'
import { inOrgWords } from '@/lib/people'
import { firstNameOf } from '@/lib/names'

const button = 'inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold disabled:opacity-60'
const primary = cn(button, 'bg-[var(--org-primary-color)] text-white hover:opacity-90')
const plain = cn(button, 'border border-border hover:bg-muted')

/** A card in a thread about something that waits on staff, beside the messages. */
function Notice({ icon: Icon, tone, children }: { icon: React.ElementType; tone?: 'warn' | 'bad' | 'good'; children: React.ReactNode }) {
  return <div className={cn('flex gap-3 rounded-2xl border px-3.5 py-3', tone === 'bad' ? 'border-red-200 dark:border-red-500/30' : 'border-border')}>
    <span className={cn('grid h-8 w-8 shrink-0 place-items-center rounded-full',
      tone === 'bad' ? 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300' : tone === 'warn' ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
        : tone === 'good' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' : 'bg-muted text-muted-foreground')}>
      <Icon size={15} aria-hidden="true" />
    </span>
    <div className="flex min-w-0 flex-1 flex-col gap-2 text-[13.5px] leading-snug">{children}</div>
  </div>
}

function Faces({ people, onPerson }: { people: PersonSummary[]; onPerson?: (person: PersonSummary) => void }) { // eslint-disable-line no-unused-vars
  return <span className="flex items-center">
    {people.slice(0, 6).map((person) => <button key={person.id} type="button" onClick={() => onPerson?.(person)} title={`${person.name}’s thread`} aria-label={`${person.name}’s thread`} className="-mr-1.5 rounded-full ring-2 ring-background">
      <PersonAvatar user={person as any} size="sm" />
    </button>)}
    {people.length > 6 ? <span className="ml-3 text-xs text-muted-foreground">+{people.length - 6}</span> : null}
  </span>
}

// A learner hears about the same step at most once in this long (REMIND_COOLDOWN in the API).
const REMIND_COOLDOWN_MS = 20 * 60 * 60 * 1000

/** The API keeps reminder times in UTC without a zone. */
const utc = (value: string) => new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : `${value}Z`)

/** A nudge still waiting out its cooldown, so the card keeps saying it was sent (FEED-738). */
export function recentReminder(at?: string | null, now = Date.now()): Date | null {
  if (!at) return null
  const when = utc(at)
  return !Number.isNaN(when.getTime()) && now - when.getTime() < REMIND_COOLDOWN_MS ? when : null
}

/** "Reminder sent today, 3:12 PM" or "Reminder sent Dec 6, 3:12 PM". */
export function reminderSentText(when: Date | null, now = new Date()) {
  if (!when) return 'Reminder sent'
  const time = when.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  const day = when.toDateString() === now.toDateString() ? 'today' : when.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  return `Reminder sent ${day}, ${time}`
}

/** Why a nudge didn't go out, in words (the API sends a reason code). */
export function skippedText(reason: string | undefined, first: string) {
  const who = first || 'they'
  if (reason === 'not_waiting') return `Nothing is waiting on ${who} for this step now`
  if (reason === 'no_account') return `${first || 'They'} can’t get reminders yet: no account`
  if (reason === 'no_chat') return `${first ? `${first}’s` : 'Their'} plan thread isn’t set up, so the reminder didn’t send`
  return 'That reminder didn’t send'
}

/**
 * A step someone is past due on. In a learner's thread, staff nudge them; in a group's, everyone
 * past due on it at once. A nudge is the step reminder learners get (once a day at most); once sent,
 * the card says when, also after a reload, and a nudge that can't go out says why (FEED-736).
 */
export function PastDueCard({ line, learner, orgId, token, onPerson }: {
  line: PastDueItem
  /** In a learner's thread: who to nudge. */
  learner?: PersonSummary
  orgId: number
  token?: string
  onPerson?: (person: PersonSummary) => void // eslint-disable-line no-unused-vars
}) {
  const [sentAt, setSentAt] = React.useState<Date | null>(null)
  const [sent, setSent] = React.useState(false)
  const [problem, setProblem] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const people = line.learners || []
  const first = firstNameOf(learner?.name)
  const earlier = recentReminder(line.last_reminded_at)
  const nudge = async () => {
    if (!line.step_key) return
    setBusy(true)
    setProblem(null)
    try {
      const result = await goalAdminApi.remind(orgId, line.assignment_uuid, line.step_key, learner?.user_uuid ? { user_uuids: [learner.user_uuid] } : {}, token)
      const recent = result.skipped.filter((item) => item.reason === 'recently_reminded')
      if (result.reminded.length) { setSent(true); setSentAt(new Date()) }
      else if (recent.length) { setSent(true); setSentAt(recentReminder(recent[0].last_reminded_at)) }
      else setProblem(result.skipped.length ? skippedText(result.skipped[0].reason, first) : 'Nobody on this step needs a reminder now')
    } catch (error: any) {
      setProblem(error?.message || 'That reminder didn’t send')
    } finally {
      setBusy(false)
    }
  }
  const done = sent || Boolean(learner && earlier)
  const sentLabel = learner ? reminderSentText(sentAt || earlier) : 'Reminded each of them'
  return <Notice icon={Clock} tone="bad">
    <span><b>{line.title}</b> is past due{line.due_date ? ` · was due ${shortDate(line.due_date)}` : ''}{people.length ? ` for ${people.length === 1 ? people[0].name : `${people.length} learners`}` : ''}</span>
    <span className="flex flex-wrap items-center gap-2">
      {people.length ? <Faces people={people} onPerson={onPerson} /> : null}
      {done ? <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-emerald-700 dark:text-emerald-300"><Check size={14} aria-hidden="true" />{sentLabel}</span>
        : <button type="button" disabled={busy} onClick={nudge} className={plain}><BellRing size={14} aria-hidden="true" />{learner ? `Nudge ${first}` : people.length > 1 ? `Nudge all ${people.length}` : 'Nudge'}</button>}
    </span>
    {problem && !done ? <span role="status" className="text-xs text-muted-foreground">{problem}</span> : null}
  </Notice>
}

/** Where a turn-in's Review goes: the assignment's review at that step, or the plan's feed when nobody assigned it. */
export function turnInHref(item: ReviewItem) {
  return item.assignment_uuid ? reviewHref({ assignment: item.assignment_uuid, stepKey: item.step_key, stepUuid: item.step_key ? null : item.step_uuid, focus: item.step_uuid })
    : routePaths.org.admin.learnerFeed(item.goal_uuid)
}

/** Work a learner turned in that waits on a review, with the way to it. */
export function ReviewCard({ item, reviewHref }: { item: ReviewItem; reviewHref?: string }) {
  return <Notice icon={ClipboardCheck}>
    <span>Turned in <b>{item.title}</b></span>
    {reviewHref ? <span><Link href={reviewHref} className={primary}><ClipboardCheck size={14} aria-hidden="true" />Review</Link></span> : null}
  </Notice>
}

/** Hand-ins on a group step waiting on you: grading goes through them and comes back here (CN-100, CN-101). */
export function GradeCard({ title, count, href }: { title: string; count: number; href: string }) {
  return <Notice icon={ClipboardCheck}>
    <span><b>{count}</b> {count === 1 ? 'hand-in' : 'hand-ins'} to grade on <b>{title}</b></span>
    <span><Link href={href} className={primary}><ClipboardCheck size={14} aria-hidden="true" />{count === 1 ? 'Review it' : `Review ${count}, one by one`}</Link></span>
  </Notice>
}

/** A learner asked for a helper on a plan; admins approve or decline right here. */
export function RequestCard({ request, orgId, token, onDone }: { request: ThreadRequest; orgId: number; token?: string; onDone: () => void }) {
  const [busy, setBusy] = React.useState(false)
  const decide = async (approve: boolean) => {
    setBusy(true)
    try {
      await peopleApi.decideHelper(orgId, request.invitation_uuid, approve, token)
      toast.success(approve ? 'Helper approved' : 'Request declined')
      onDone()
    } catch (error: any) {
      toast.error(error?.message || 'That didn’t go through')
    } finally {
      setBusy(false)
    }
  }
  const helper = request.helper?.name || request.email
  return <Notice icon={Hand} tone="warn">
    <span><b>{firstNameOf(request.learner?.name) || 'They'}</b> asked to add {helper}{request.role ? ` as ${request.role.name.toLowerCase()}` : ''} on {request.goal.title}</span>
    <span className="text-xs text-muted-foreground">Helpers see {request.goal.title} only, and can message staff about it.</span>
    <span className="flex gap-2">
      <button type="button" disabled={busy} onClick={() => decide(true)} className={primary}><Check size={14} aria-hidden="true" />Approve</button>
      <button type="button" disabled={busy} onClick={() => decide(false)} className={plain}>Decline</button>
    </span>
  </Notice>
}

/** They asked for a plan in Discover; staff who decide accept (they get the plan, and become a learner) or decline. Either way they're told here. */
export function PlanRequestCard({ request, token, onDone }: { request: JoinRequest; token?: string; onDone: () => void }) {
  const [busy, setBusy] = React.useState(false)
  const first = request.user?.first_name || request.user?.username || 'They'
  const decide = async (accept: boolean) => {
    if (!token) return
    setBusy(true)
    try {
      if (accept) await planJoiningApi.accept(request.request_uuid, token)
      else await planJoiningApi.reject(request.request_uuid, token)
      toast.success(accept ? `Accepted. ${first} has the plan now.` : 'Declined. They’ve been told.')
      onDone()
    } catch (error: any) {
      toast.error(error?.message || 'That didn’t go through')
    } finally {
      setBusy(false)
    }
  }
  return <Notice icon={Route} tone="warn">
    <span><b>{first}</b> asked for <b>{request.plan?.title || 'a plan'}</b> in Discover</span>
    {request.message ? <span className="text-muted-foreground">“{request.message}”</span> : null}
    <span className="flex gap-2">
      <button type="button" disabled={busy} onClick={() => decide(true)} className={primary}><Check size={14} aria-hidden="true" />Accept</button>
      <button type="button" disabled={busy} onClick={() => decide(false)} className={plain}>Decline</button>
    </span>
  </Notice>
}

/** Someone asking to join; approving takes a learner seat (or, with no account yet, sends them an invitation). */
export function JoinRequestCard({ request, token, onDone }: { request: OrgJoinRequest; token?: string; onDone: () => void }) {
  const [busy, setBusy] = React.useState(false)
  const name = request.person?.name || request.name || request.email
  const decide = async (approve: boolean) => {
    if (!token) return
    setBusy(true)
    try {
      const answered = await joinRequestsApi.answer(request.request_uuid, approve, token)
      toast.success(!approve ? 'Declined. They’ve been emailed.' : answered.invited ? `Invited ${request.email} to sign up.` : inOrgWords(`${name} is a learner now.`))
      onDone()
    } catch (error: any) {
      toast.error(error?.message || 'That didn’t go through')
    } finally {
      setBusy(false)
    }
  }
  return <Notice icon={DoorOpen} tone="warn">
    <span><b>{name}</b> asked to join{request.person ? '' : ` · ${request.email}`}</span>
    {request.message ? <span className="text-muted-foreground">“{request.message}”</span> : null}
    <span className="flex gap-2">
      <button type="button" disabled={busy} onClick={() => decide(true)} className={primary}><Check size={14} aria-hidden="true" />Approve</button>
      <button type="button" disabled={busy} onClick={() => decide(false)} className={plain}>Decline</button>
    </span>
  </Notice>
}

/**
 * In a group's thread: who asked about a step in their own thread. Staff open one to answer there, or
 * answer once for everyone (CN-93): the answer goes to the whole group on that step, and lands in each
 * learner's own thread too.
 */
export function AskedCard({ item, onPerson, onAnswer }: {
  item: AskedItem
  onPerson: (person: PersonSummary) => void // eslint-disable-line no-unused-vars
  /** Sends one answer to the whole group, about this step. */
  onAnswer?: (body: string) => Promise<void> // eslint-disable-line no-unused-vars
}) {
  const [open, setOpen] = React.useState(false)
  const [body, setBody] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const field = React.useId()
  const send = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!onAnswer || !body.trim()) return
    setBusy(true)
    try { await onAnswer(body.trim()); setBody(''); setOpen(false); toast.success(`Sent to the whole group and to each learner’s own thread`) }
    catch (err: any) { toast.error(err?.message || 'That didn’t send') } finally { setBusy(false) }
  }
  return <Notice icon={MessageCircleQuestion} tone="warn">
    <span>{item.learners.length === 1 ? inOrgWords(`${item.learners[0].name} asked`) : inOrgWords(`${item.learners.length} learners asked`)} about <b>{item.title}</b></span>
    <span className="flex flex-wrap items-center gap-3"><Faces people={item.learners} onPerson={onPerson} /><span className="text-xs text-muted-foreground">Open one to answer in their thread</span></span>
    {onAnswer && item.step_key ? (open
      ? <form onSubmit={send} className="flex flex-col gap-2">
        <label htmlFor={field} className="text-xs font-semibold">Your answer to everyone in the group</label>
        <textarea id={field} autoFocus value={body} onChange={(event) => setBody(event.target.value)} rows={3} maxLength={4000}
          className="w-full resize-y rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]" />
        <span className="text-xs text-muted-foreground">Everyone in the group sees it on this step, and it shows in each learner’s own thread.</span>
        <span className="flex flex-wrap gap-2">
          <button type="submit" disabled={busy || !body.trim()} className={primary}>{busy ? 'Sending…' : 'Send to everyone'}</button>
          <button type="button" disabled={busy} onClick={() => setOpen(false)} className={plain}>Cancel</button>
        </span>
      </form>
      : <span><button type="button" onClick={() => setOpen(true)} className={plain}>Answer once for everyone</button></span>) : null}
  </Notice>
}
