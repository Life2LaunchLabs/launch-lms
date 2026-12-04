'use client'

import React from 'react'
import { Check, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useStepActions } from '@components/Goals/useGoalActions'
import { asksForSomething } from '@components/Goals/steps/step'
import type { Goal, Step, StepKindConfig } from '@services/goals/types'

import { tr } from '@/lib/tr'

/** A step that asks for nothing is done straight from the path (PN-11, PN-22): no part to save, no one to review it. */
export function completesFromPath(step: Step, canWork: boolean): boolean {
  return canWork && step.type === 'step' && !asksForSomething(step.config as StepKindConfig) && step.completed_by === 'learner' && !step.review_required
    && (step.state === 'open' || step.state === 'started' || step.state === 'retry')
}

/** The round check at the end of such a step's row: one tap completes it, without opening it. */
export function QuickDone({ goal, step, token, className }: { goal: Goal; step: Step; token?: string; className?: string }) {
  const actions = useStepActions(goal, step, token, () => undefined)
  return <button type="button" disabled={actions.busy} onClick={() => void actions.setStatus('completed')} aria-label={tr('goals.quick_done.mark_title_done', 'Mark {{title}} done', { title: step.title })}
    className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-full border-2 border-border bg-card text-muted-foreground transition hover:border-[var(--plan-face)] hover:text-[var(--plan-accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60', className)}>
    {actions.busy ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <Check size={18} strokeWidth={3} aria-hidden="true" />}
  </button>
}
