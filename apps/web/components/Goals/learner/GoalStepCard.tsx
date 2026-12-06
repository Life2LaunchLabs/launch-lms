'use client'

import { Tx } from '@components/Utils/useContentTranslation'
import React from 'react'
import type { Icon } from '@phosphor-icons/react'
import { PlanStepCard, type PlanStepState } from '@components/Plans/parts'
import { completesFromPath } from '@components/Goals/path/QuickDone'
import { showsTakes, stepTakes } from '@components/Goals/path/stepTakes'
import { statusLine } from '@components/Goals/path/stepText'
import { stepDefinition } from '@components/Goals/steps'
import { stepIcon } from '@components/Goals/steps/stepIcons'
import { useStepActions } from '@components/Goals/useGoalActions'
import type { Goal, Step } from '@services/goals/types'
import { RowStatus, StepTakesLine, stepAccess, type PathPerspective, type PathViewer } from './GoalStepRow'

/**
 * Which D-1 card state a step shows: where it stands first (done, sent back, waiting, locked), then the one step
 * Up next, then what tapping it does (an activity, a check, or its tray).
 */
export function cardState(step: Step, { next, checks }: { next: boolean; checks: boolean }): PlanStepState {
  if (step.state === 'done') return 'done'
  if (step.state === 'retry') return 'sent-back'
  if (step.state === 'waiting') return 'waiting'
  if (step.state === 'locked') return 'locked'
  if (next) return 'up-next'
  if (step.type === 'activity') return 'activity'
  return checks ? 'check-only' : 'has-parts'
}

/** States whose node shows the step's own icon; the others show what they mean (a lock, an eye, a note sent back). */
const OWN_ICON: PlanStepState[] = ['up-next', 'check-only', 'has-parts', 'done']

/**
 * A step on the learner's goal page as a D-1 card (DEV-323): tapping it opens its tray, a step that asks for
 * nothing is checked off from the card (PN-11), and the line under the title says what it takes (PN-03) or where
 * it stands (PN-51, PN-52).
 */
export function GoalStepCard({ goal, step, viewer, perspective, next, selected, onOpen, after }: {
  goal: Goal
  step: Step
  viewer: PathViewer
  perspective: PathPerspective
  /** This is the step Up next. */
  next: boolean
  selected: boolean
  onOpen: () => void
  /** Lines under the card, such as Coach's suggested changes to it. */
  after?: React.ReactNode
}) {
  const definition = stepDefinition(step.type)
  const checks = completesFromPath(step, stepAccess(goal, perspective, viewer.viewerUserId).canWork)
  const actions = useStepActions(goal, step, viewer.token, () => undefined)
  const state = cardState(step, { next, checks })
  const takes = showsTakes(step) && step.state !== 'locked' ? stepTakes(step) : []
  const status = statusLine(step)
  const meta = takes.length ? <StepTakesLine text={definition.statusLine?.(step as never) ?? ''} takes={takes} />
    : status ? <RowStatus text={status} state={step.state} /> : null
  const icon = OWN_ICON.includes(state) ? stepIcon(step, definition.icon) as unknown as Icon : undefined
  return <li id={`step-${step.step_uuid}`} data-step-shell={step.step_uuid} data-step-state={step.state} aria-current={selected || undefined} className="scroll-mt-28">
    <PlanStepCard state={state} title={step.title} titleContent={goal.source !== 'none' ? <Tx text={step.title} /> : undefined} meta={meta} icon={icon}
      onOpen={onOpen} onCheck={checks ? () => void actions.setStatus('completed') : undefined} checking={actions.busy}
      className={selected ? '[&>div:last-child]:ring-2 [&>div:last-child]:ring-[var(--plan-face)] [&>div:last-child]:ring-offset-2 [&>div:last-child]:ring-offset-background' : undefined} />
    {after}
  </li>
}
