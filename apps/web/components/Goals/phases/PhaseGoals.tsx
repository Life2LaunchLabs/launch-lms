'use client'

import React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CaretDown, CheckCircle, ClipboardText, Plus, Sparkle, type Icon } from '@phosphor-icons/react'
import { PhaseGoalHeader, PhaseStepCard } from '@components/Plans/phase-parts/PhaseGoal'
import { planVars } from '@components/Goals/planColors'
import { getUriWithOrg, routePaths } from '@services/config/config'
import type { PhaseGoalRow, PhaseGoalStep } from '@services/goals/home'
import type { GoalSummary } from '@services/goals/types'
import { tr } from '@/lib/tr'

/** Each step kind's mark on the phase page (PH-06). */
const KIND_ICONS: Record<string, Icon> = { step: ClipboardText, activity: Sparkle, complete: CheckCircle }

const atNoon = (date: string) => new Date(`${date.slice(0, 10)}T12:00:00`)

/** "Fri" for a day in the coming week, else "Thu, Feb 12". */
export function dayName(date: string, today = new Date()): string {
  const day = atNoon(date)
  const days = Math.round((day.getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12).getTime()) / 86_400_000)
  // Today and the days either side read as words, not a weekday (DEV-331).
  if (days === 0) return tr('goals.phase_goals.today', 'today')
  if (days === 1) return tr('goals.phase_goals.tomorrow', 'tomorrow')
  if (days === -1) return tr('goals.phase_goals.yesterday', 'yesterday')
  return Math.abs(days) < 7 ? day.toLocaleDateString(undefined, { weekday: 'short' }) : day.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
}

/** The one line under a step on why it's there (PH-06). */
export function stepReason(step: PhaseGoalStep, today = new Date()): string {
  if (step.reason === 'sent_back') return step.note ? tr('goals.phase_goals.sent_back_note', 'Sent back · {{note}}', { note: step.note }) : tr('goals.phase_goals.sent_back', 'Sent back')
  if (step.reason === 'overdue') return step.due_date ? tr('goals.phase_goals.overdue_was_due', 'Overdue · was due {{day}}', { day: dayName(step.due_date, today) }) : tr('goals.phase_goals.overdue', 'Overdue')
  if (step.reason === 'due' && step.due_date) return tr('goals.phase_goals.due', 'Due {{day}}', { day: dayName(step.due_date, today) })
  return tr('goals.phase_goals.up_next', 'Up next')
}

/** One open goal: its name and progress (opens the plan), then the steps that need the learner (PH-04, PH-05). */
function PhaseGoal({ row, color, orgslug, threshold }: { row: PhaseGoalRow; color: string; orgslug: string; threshold?: boolean }) {
  const router = useRouter()
  const plan = routePaths.org.plan(row.goal_uuid)
  return <section aria-label={row.title} data-plan="" style={planVars(color)} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
    {/* minmax(0,1fr): a long goal name truncates instead of widening the page on a phone (DEV-330). */}
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-0.5">
      <PhaseGoalHeader name={row.title} done={row.progress.done} total={row.progress.total} onOpen={() => router.push(getUriWithOrg(orgslug, plan))} />
      {row.given_by ? <span className="pl-1 text-xs font-bold text-muted-foreground">{tr('goals.phase_goals.from', 'From {{name}}', { name: row.given_by })}</span> : null}
      {/* TR-12: a goal to finish before the move is marked as part of the threshold. */}
      {threshold ? <span className="ml-1 w-fit rounded-[10px] bg-[#e8efff] px-2 py-[3px] text-[11px] font-bold text-[#2f5bd0] dark:bg-[#2b5be0]/25 dark:text-[#8db8ff]">{tr('goals.phase_goals.threshold', 'Part of your threshold')}</span> : null}
    </div>
    {row.steps.length ? <ul className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">{row.steps.map((step) => <li key={step.step_uuid}>
      <PhaseStepCard title={step.title} meta={stepReason(step)} icon={KIND_ICONS[step.type] || ClipboardText} attention={step.reason === 'sent_back' || step.reason === 'overdue'}
        onOpen={() => router.push(getUriWithOrg(orgslug, `${plan}?step=${encodeURIComponent(step.step_uuid)}`))} />
    </li>)}</ul> : <p className="pl-1 text-sm font-semibold text-muted-foreground">{tr('goals.phase_goals.nothing_waiting', 'Nothing waiting on you here right now.')}</p>}
    {row.more_due ? <p className="pl-1 text-xs font-bold text-muted-foreground">{tr('goals.phase_goals.more_due', '{{count}} more due this week', { count: row.more_due })}</p> : null}
  </section>
}

/**
 * The phase page's main column (PH-03 to PH-10): the learner's open goals in the phase, each with the steps that
 * need them, Add a goal under them (the empty card offers its own ways in, so not with it), and the finished goals in one closed group below.
 */
export default function PhaseGoals({ rows, finished, colorOf, orgslug, onAdd, busy, empty, threshold }: {
  rows: PhaseGoalRow[]
  finished: GoalSummary[]
  colorOf: (uuid: string) => string // eslint-disable-line no-unused-vars -- a parameter name in a function type
  orgslug: string
  onAdd: () => void
  busy?: boolean
  /** What shows when the phase has no open goals. */
  empty?: React.ReactNode
  /** Goals to finish before the move out of this phase (TR-12). */
  threshold?: Set<string>
}) {
  return <div className="flex flex-col gap-7">
    {rows.length ? rows.map((row) => <PhaseGoal key={row.goal_uuid} row={row} color={colorOf(row.goal_uuid)} orgslug={orgslug} threshold={threshold?.has(row.goal_uuid)} />) : empty}
    {rows.length || !empty ? <button type="button" onClick={onAdd} disabled={busy} className="inline-flex w-fit items-center gap-2 rounded-lg px-1 text-[15px] font-bold text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[hsl(var(--brand))] disabled:opacity-60">
      <Plus size={16} weight="bold" aria-hidden="true" />{busy ? tr('goals.phase_page.starting', 'Starting…') : tr('goals.phase_goals.add_a_goal', 'Add a goal')}
    </button> : null}
    {finished.length ? <details className="group rounded-[18px] bg-card shadow-[0_0_0_1.5px_hsl(var(--border))]">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-extrabold [&::-webkit-details-marker]:hidden">
        {tr('goals.phase_goals.finished_count', 'Finished ({{count}})', { count: finished.length })}
        <CaretDown size={16} weight="bold" className="text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <ul className="grid gap-1 px-2 pb-2">{finished.map((goal) => <li key={goal.goal_uuid}>
        <Link href={getUriWithOrg(orgslug, routePaths.org.plan(goal.goal_uuid))} style={planVars(colorOf(goal.goal_uuid))} className="flex items-center gap-2 rounded-xl px-2 py-2 text-[15px] font-bold hover:bg-muted">
          <CheckCircle size={18} weight="fill" className="shrink-0 text-[var(--plan-face)]" aria-hidden="true" /><span className="min-w-0 flex-1 truncate">{goal.title}</span>
        </Link>
      </li>)}</ul>
    </details> : null}
  </div>
}
