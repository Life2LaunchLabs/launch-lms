'use client'

import React from 'react'
import { Check, Compass, ListChecks, Rows } from '@phosphor-icons/react'
import { PLAN_HEADER_BUTTON } from '@components/Plans/parts'
import { Dialog, DialogContent, DialogTitle } from '@components/ui/dialog'
import { planVars } from '@components/Goals/planColors'
import type { GoalSummary } from '@services/goals/types'
import type { LifeDoc } from '@services/life/life'
import { phaseOfGoal } from './phases'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'

export type GoalGroup = { key: string; title: string; goals: GoalSummary[] }

/**
 * The learner's goals for the switcher (PN-06): the open goal's phase first, then each other phase in plan order,
 * then goals in no phase of theirs (ones they help with).
 */
export function groupGoals(goals: GoalSummary[], life: LifeDoc | null | undefined, currentUuid: string): GoalGroup[] {
  const phaseOf = (goal: GoalSummary) => (life && goal.is_subject ? phaseOfGoal(life, goal.goal_uuid) : null)
  const here = goals.find((goal) => goal.goal_uuid === currentUuid)
  const first = here ? phaseOf(here) : null
  const phases = [...(life?.phases || [])].filter((phase) => !phase.pass).sort((a, b) => (a.id === first ? -1 : b.id === first ? 1 : 0))
  const groups: GoalGroup[] = phases.map((phase) => ({ key: phase.id, title: phase.title, goals: goals.filter((goal) => phaseOf(goal) === phase.id) }))
  const loose = goals.filter((goal) => !phaseOf(goal) || !phases.some((phase) => phase.id === phaseOf(goal)))
  if (loose.length) groups.push({ key: 'other', title: groups.length ? tr('goals.goal_switcher.other_goals', 'Other goals') : tr('goals.goal_switcher.your_goals', 'Your goals'), goals: loose })
  return groups.filter((group) => group.goals.length)
}

/** What a goal row says under its name: what's next, or how far along it is. */
function subtitle(goal: GoalSummary): string {
  const count = tr('goals.goal_switcher.done_of_total', '{{done}} of {{total}} done', { done: goal.progress.done, total: goal.progress.total })
  return goal.next_step ? tr('goals.goal_switcher.up_next', 'Up next: {{step}}', { step: goal.next_step }) : count
}

/** The open goal's "Your goals" sheet: back to its phase, then every other goal, its phase's first (PN-05, PN-06). */
export default function GoalSwitcher({ goals, life, currentUuid, colorOf, onChoose, backPhase, onBackToPhase, round = false }: {
  goals: GoalSummary[]
  life: LifeDoc | null | undefined
  currentUuid: string
  colorOf: (uuid: string) => string // eslint-disable-line no-unused-vars -- a parameter name in a function type
  onChoose: (goal: GoalSummary) => void // eslint-disable-line no-unused-vars -- a parameter name in a function type
  backPhase?: { title: string } | null
  onBackToPhase?: () => void
  /** The round plan switcher on the plan header (D-33), instead of the page header's text button. */
  round?: boolean
}) {
  const [open, setOpen] = React.useState(false)
  const groups = groupGoals(goals, life, currentUuid)
  if (goals.length < 2 && !backPhase) return null
  return <>
    {round ? <button type="button" onClick={() => setOpen(true)} aria-label={tr('goals.goal_switcher.your_goals', 'Your goals')} className={PLAN_HEADER_BUTTON}>
      <ListChecks size={24} weight="bold" aria-hidden="true" />
    </button> : <button type="button" onClick={() => setOpen(true)} className="ml-auto inline-flex h-10 items-center gap-2 rounded-xl px-2.5 text-sm font-bold text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[hsl(var(--brand))]">
      <Rows size={18} weight="bold" aria-hidden="true" /><span className="hidden sm:inline">{tr('goals.goal_switcher.your_goals', 'Your goals')}</span><span className="sr-only sm:hidden">{tr('goals.goal_switcher.your_goals', 'Your goals')}</span>
    </button>}
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="bottom-0 top-auto max-h-[85svh] translate-y-0 overflow-y-auto rounded-t-[28px] p-5 sm:bottom-auto sm:top-[50%] sm:translate-y-[-50%]">
        <DialogTitle className="text-xl font-extrabold">{tr('goals.goal_switcher.your_goals', 'Your goals')}</DialogTitle>
        <div className="mt-4 grid gap-4">
          {backPhase && onBackToPhase ? <button type="button" onClick={() => { setOpen(false); onBackToPhase() }} className="inline-flex w-fit items-center gap-2.5 rounded-2xl bg-muted px-4 py-3 text-[15px] font-bold hover:bg-raised">
            <Compass size={20} weight="fill" className="text-brand" aria-hidden="true" />{tr('goals.goal_switcher.back_to', 'Back to {{title}}', { title: backPhase.title })}
          </button> : null}
          {groups.map((group) => <section key={group.key} aria-label={group.title} className="grid gap-2">
            <h3 className="text-xs font-extrabold uppercase tracking-[0.06em] text-muted-foreground">{group.title}</h3>
            <ul className="grid gap-2">{group.goals.map((goal) => {
              const current = goal.goal_uuid === currentUuid
              return <li key={goal.goal_uuid}>
                <button type="button" aria-current={current ? 'page' : undefined} onClick={() => { setOpen(false); if (!current) onChoose(goal) }} style={planVars(colorOf(goal.goal_uuid))}
                  className={cn('flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left shadow-[0_0_0_1.5px_hsl(var(--border))] hover:bg-muted', current && 'bg-brand-soft shadow-none')}>
                  <span className="size-3 shrink-0 rounded-full bg-[var(--plan-face)]" aria-hidden="true" />
                  <span className="grid min-w-0 flex-1">
                    <span className="truncate text-[15px] font-bold">{goal.title}</span>
                    <span className="truncate text-xs font-semibold text-muted-foreground">{subtitle(goal)}</span>
                  </span>
                  {current ? <Check size={20} weight="bold" className="shrink-0 text-brand" aria-label={tr('goals.goal_switcher.open_now', 'Open now')} /> : null}
                </button>
              </li>
            })}</ul>
          </section>)}
        </div>
      </DialogContent>
    </Dialog>
  </>
}
