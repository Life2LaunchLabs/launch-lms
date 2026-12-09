'use client'

import React from 'react'
import { ChatCircleText, Plus, Sparkle } from '@phosphor-icons/react'
import { useGoalEditing } from '@components/Goals/edit/GoalEditing'
import { SuggestedStepLine } from '@components/Goals/edit/GoalProposals'
import { ownStepInput } from '@components/Goals/edit/OwnStepSheet'
import type { PendingStep, SuggestionKind } from '@components/Goals/edit/useGoalProposals'
import { useGoalMutation } from '@components/Goals/useGoalActions'
import { goalsApi } from '@services/goals/goals'
import type { Goal } from '@services/goals/types'
import { tr } from '@/lib/tr'

// eslint-disable-next-line no-unused-vars
type OnSettled = (item: { runUuid: string; active: boolean }, localId: string, kind: SuggestionKind, decision: string) => void

/**
 * One "Add a step" field: type a title and press Enter, and the step goes on the goal with an icon picked from its
 * title. The field stays open for the next one.
 */
export function StepComposer({ goal, stageUuid, token }: { goal: Goal; stageUuid: string | null; token?: string }) {
  const [title, setTitle] = React.useState('')
  const { busy, run } = useGoalMutation(goal.goal_uuid)
  const input = React.useRef<HTMLInputElement>(null)
  const add = async () => {
    const text = title.trim()
    if (!text || busy) return
    try {
      await run(() => goalsApi.addStep(goal.goal_uuid, { type: 'step', ...ownStepInput(text, null, '', [], ''), stage_uuid: stageUuid }, token))
      setTitle('')
      input.current?.focus()
    } catch { /* useGoalMutation said what went wrong */ }
  }
  return <form onSubmit={(event) => { event.preventDefault(); void add() }}
    className="flex min-h-[60px] items-center gap-3 rounded-2xl border-[1.5px] border-border bg-card px-4 transition focus-within:border-[var(--plan-face)]">
    <button type="submit" disabled={busy || !title.trim()} aria-label={tr('goals.own_goal.add_this_step', 'Add this step')}
      className="grid size-7 shrink-0 place-items-center rounded-full bg-[color-mix(in_srgb,var(--plan-face)_16%,transparent)] text-[var(--plan-accent)] transition enabled:hover:bg-[var(--plan-face)] enabled:hover:text-[var(--plan-face-ink)] disabled:cursor-default">
      <Plus size={16} weight="bold" aria-hidden="true" />
    </button>
    <input ref={input} value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} disabled={busy}
      aria-label={tr('goals.goal_editing.add_a_step', 'Add a step')} placeholder={tr('goals.goal_editing.add_a_step', 'Add a step')}
      className="min-w-0 flex-1 bg-transparent text-base font-medium outline-none placeholder:text-muted-foreground" />
  </form>
}

/**
 * A learner's own goal with no stages (New goal round 1, Henry 2026-12-08): one checklist under STEPS, the Add a step
 * field, Coach's ideas for the goal as chips that add the step in one tap, and Not sure? Plan it with Coach. Stages
 * come from Goal options when the goal gets bigger.
 */
export default function OwnGoalChecklist({ goal, stageUuid, ideas, onSettled, onPlanWithCoach, children }: {
  goal: Goal; stageUuid: string | null; ideas: PendingStep[]; onSettled: OnSettled
  /** Starts planning with Coach; left out while Coach is already planning or can't. */
  onPlanWithCoach?: () => void
  /** The goal's steps, as cards. */
  children?: React.ReactNode
}) {
  const editing = useGoalEditing()
  return <section aria-labelledby="own-goal-steps" className="flex flex-col gap-2.5 pt-2">
    <h2 id="own-goal-steps" className="px-1 text-xs font-extrabold uppercase tracking-[0.08em] text-muted-foreground">{tr('goals.own_goal.steps', 'Steps')}</h2>
    {children}
    {editing?.structure ? <StepComposer goal={goal} stageUuid={stageUuid} token={editing.token} /> : null}
    {ideas.length ? <div className="flex flex-col gap-2 pt-1">
      <p className="flex items-center gap-1.5 px-1 text-xs font-bold text-muted-foreground"><Sparkle size={14} weight="fill" aria-hidden="true" className="text-[var(--plan-accent)]" />{tr('goals.own_goal.ideas', 'Ideas for this goal · tap to add')}</p>
      <ul aria-label={tr('goals.own_goal.ideas_label', 'Ideas for this goal')} className="flex flex-wrap gap-2">
        {ideas.map((item) => <SuggestedStepLine key={item.step.local_id} chip goal={goal} item={item} token={editing?.token} onSettled={onSettled} />)}
      </ul>
    </div> : null}
    {onPlanWithCoach ? <button type="button" onClick={onPlanWithCoach}
      className="flex min-h-9 w-fit items-center gap-2 rounded-xl px-1 text-sm font-bold text-[var(--plan-accent)] transition hover:underline focus-visible:outline-2 focus-visible:outline-offset-2">
      <ChatCircleText size={16} weight="bold" aria-hidden="true" />{ideas.length ? tr('goals.own_goal.not_sure_plan_with_coach', 'Not sure? Plan it with Coach') : tr('goals.own_goal.plan_with_coach', 'Plan it with Coach')}
    </button> : null}
  </section>
}
