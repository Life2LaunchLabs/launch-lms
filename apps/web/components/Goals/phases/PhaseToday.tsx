'use client'

import React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CaretDown, CheckCircle, ClipboardText, Sparkle, type Icon } from '@phosphor-icons/react'
import { DoneTodayRow, GoalChip, GoalsHeading, PhaseGoalCard, PhaseStepCard, StartHereCard, TodayCount } from '@components/Plans/phase-parts'
import { GoalIconMark } from '@components/Goals/goalIcons'
import { planVars } from '@components/Goals/planColors'
import { getUriWithOrg, routePaths } from '@services/config/config'
import type { PhaseGoalRow } from '@services/goals/home'
import type { GoalIcon, GoalSummary } from '@services/goals/types'
import { tr } from '@/lib/tr'
import { startNote, stepStatus, todayList, type TodayStep } from './today'

/** Each step kind's mark on the Today list (PH-06). */
const KIND_ICONS: Record<string, Icon> = { step: ClipboardText, activity: Sparkle, complete: CheckCircle }

/**
 * The Goals tab (DEV-353): one Today list compiled from the steps of all the learner's goals in the phase, most
 * pressing first, with the first in Start here and the ones finished today folded into one row; then the goals as
 * colored cards, and Add.
 */
export default function PhaseToday({ rows, goals, finished, colorOf, orgslug, onAdd, busy, empty, threshold }: {
  rows: PhaseGoalRow[]
  /** The learner's open goals in the phase, for the goal cards. */
  goals: GoalSummary[]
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
  const router = useRouter()
  const [showDone, setShowDone] = React.useState(false)
  const list = React.useMemo(() => todayList(rows), [rows])
  const open = (step: { step_uuid: string; goal: { goal_uuid: string } }) => router.push(getUriWithOrg(orgslug, `${routePaths.org.plan(step.goal.goal_uuid)}?step=${encodeURIComponent(step.step_uuid)}`))
  const chip = (goal: TodayStep['goal']) => <GoalChip name={goal.title} icon={<GoalIconMark icon={goal.icon as GoalIcon | null} size={14} />} />
  const progressOf = (goal: GoalSummary) => rows.find((row) => row.goal_uuid === goal.goal_uuid)?.progress || goal.progress

  if (!goals.length && !rows.length) return <div className="flex flex-col gap-6">{empty}<FinishedGoals finished={finished} colorOf={colorOf} orgslug={orgslug} /></div>
  return <div className="flex flex-col gap-6">
    <section aria-label={tr('plans.today.today', 'Today')} data-today="" className="flex min-w-0 flex-col gap-2.5">
      <TodayCount done={list.count.done} total={list.count.total} />
      <div className="h-1" />
      {list.start ? <div style={planVars(colorOf(list.start.goal.goal_uuid))} data-plan="">
        <StartHereCard title={list.start.title} note={startNote(list.start)} chip={chip(list.start.goal)} onStart={() => open(list.start!)} />
      </div> : <p className="rounded-[20px] bg-card px-5 py-6 text-center text-sm font-semibold text-muted-foreground">
        {list.count.done ? tr('plans.today.all_done', 'All done for today. Nice work.') : tr('goals.phase_goals.nothing_waiting', 'Nothing waiting on you here right now.')}
      </p>}
      {list.rest.length ? <ul className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2.5">{list.rest.map((step) => <li key={step.step_uuid} data-plan="" style={planVars(colorOf(step.goal.goal_uuid))}>
        <PhaseStepCard title={step.title} chip={chip(step.goal)} meta={stepStatus(step)} icon={KIND_ICONS[step.type] || ClipboardText} attention={step.reason === 'sent_back' || step.reason === 'overdue'} onOpen={() => open(step)} />
      </li>)}</ul> : null}
      {list.done.length ? <DoneTodayRow count={list.done.length} open={showDone} onToggle={() => setShowDone((v) => !v)}>
        <ul className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">{list.done.map((step) => <li key={step.step_uuid} data-plan="" style={planVars(colorOf(step.goal.goal_uuid))}>
          <button type="button" onClick={() => open(step)} className="flex w-full min-w-0 items-center gap-3 rounded-[18px] px-3 py-2.5 text-left hover:bg-muted">
            <CheckCircle size={20} weight="fill" className="shrink-0 text-[var(--plan-face)]" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-muted-foreground line-through decoration-1">{step.title}</span>
            {chip(step.goal)}
          </button>
        </li>)}</ul>
      </DoneTodayRow> : null}
    </section>
    <section aria-label={tr('plans.today.your_goals', 'Your goals')} className="flex min-w-0 flex-col gap-2.5">
      <GoalsHeading onAdd={onAdd} busy={busy} />
      <ul className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">{goals.map((goal) => {
        const p = progressOf(goal)
        return <li key={goal.goal_uuid} data-plan="" style={planVars(colorOf(goal.goal_uuid))} className="grid gap-1">
          <PhaseGoalCard name={goal.title} icon={<GoalIconMark icon={goal.icon} size={22} />} done={p.done} total={p.total} onOpen={() => router.push(getUriWithOrg(orgslug, routePaths.org.plan(goal.goal_uuid)))} />
          {/* TR-12: a goal to finish before the move is marked as part of the threshold. */}
          {threshold?.has(goal.goal_uuid) ? <span className="ml-1 w-fit text-[11px] font-bold text-[hsl(var(--ask))]">{tr('goals.phase_goals.threshold', 'Part of your threshold')}</span> : null}
        </li>
      })}</ul>
      <FinishedGoals finished={finished} colorOf={colorOf} orgslug={orgslug} />
    </section>
  </div>
}

/** The finished goals in one closed group. */
function FinishedGoals({ finished, colorOf, orgslug }: { finished: GoalSummary[]; colorOf: (uuid: string) => string; orgslug: string }) { // eslint-disable-line no-unused-vars
  if (!finished.length) return null
  return <details className="group rounded-[18px] bg-card">
    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-semibold [&::-webkit-details-marker]:hidden">
      {tr('goals.phase_goals.finished_count', 'Finished ({{count}})', { count: finished.length })}
      <CaretDown size={16} weight="bold" className="text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
    </summary>
    <ul className="grid gap-1 px-2 pb-2">{finished.map((goal) => <li key={goal.goal_uuid}>
      <Link href={getUriWithOrg(orgslug, routePaths.org.plan(goal.goal_uuid))} style={planVars(colorOf(goal.goal_uuid))} className="flex items-center gap-2 rounded-xl px-2 py-2 text-[15px] font-bold hover:bg-muted">
        <CheckCircle size={18} weight="fill" className="shrink-0 text-[var(--plan-face)]" aria-hidden="true" /><span className="min-w-0 flex-1 truncate">{goal.title}</span>
      </Link>
    </li>)}</ul>
  </details>
}
