'use client'

import useSWR from 'swr'
import type { HubEditRun, HubEditRunEvent } from '@services/hub/advisor'
import { goalsApi, goalUrl } from '@services/goals/goals'
import type { Goal } from '@services/goals/types'
import { useGoalProposals, type PendingStep } from '@components/Goals/edit/useGoalProposals'
import { useSuggestedStep } from '@components/Goals/edit/GoalProposals'
import { PlanChangeCard } from '../library/PlanChangeCard'
import { tr } from '@/lib/tr'

/** The steps one turn of Coach's session proposed, by their local ids. */
export function proposedStepIds(events: HubEditRunEvent[]): string[] {
  return events.flatMap((event) => {
    if (event.kind !== 'steps.proposed') return []
    const steps = (event.payload?.operation as { steps?: Array<{ local_id?: string }> } | undefined)?.steps || []
    return steps.flatMap((step) => step.local_id ? [step.local_id] : [])
  })
}

/** Where a suggested step goes, for the card's eyebrow: "Add to stage 1", or the goal when it has no stages. */
export function addToLabel(goal: Pick<Goal, 'stages'>, stageUuid: string) {
  const index = goal.stages.findIndex((stage) => stage.stage_uuid === stageUuid)
  return index >= 0 ? tr('coach.plan_change.add_to_stage', 'Add to stage {{number}}', { number: index + 1 }) : tr('coach.plan_change.add_to_goal', 'Add to your goal')
}

/**
 * When Coach offers to add a step in a session on the learner's goal, the offer shows in the chat as a plan change card
 * (D3) the learner can take or leave there, as well as on the goal page (DEV-356).
 */
export default function HubStepChangeCards({ events, run, token }: { events: HubEditRun['events']; run: HubEditRun | null; token?: string }) {
  const ids = proposedStepIds(events)
  const goalUuid = run?.status === 'active' && run.scope.kind === 'goal' ? run.scope.target_uuid || '' : ''
  const { data: goal } = useSWR<Goal>(ids.length && goalUuid && token ? goalUrl(goalUuid) : null, () => goalsApi.get(goalUuid, token), { revalidateOnFocus: false })
  if (!goal || !ids.length) return null
  return <GoalStepCards goal={goal} ids={ids} token={token} />
}

function GoalStepCards({ goal, ids, token }: { goal: Goal; ids: string[]; token?: string }) {
  const proposals = useGoalProposals(goal, token)
  const steps = proposals.steps.filter((item) => ids.includes(item.step.local_id))
  if (!steps.length) return null
  return <div className="space-y-2">{steps.map((item) => <StepCard key={item.step.local_id} goal={goal} item={item} token={token} onSettled={proposals.settle} />)}</div>
}

function StepCard({ goal, item, token, onSettled }: { goal: Goal; item: PendingStep; token?: string; onSettled: ReturnType<typeof useGoalProposals>['settle'] }) {
  const { label, saving, keep, drop } = useSuggestedStep(goal, item, token, onSettled)
  return <PlanChangeCard eyebrow={addToLabel(goal, item.stageUuid)} title={label} busy={saving} onAdd={() => void keep()} onDismiss={() => void drop()} />
}
