import { goalSteps, type Goal, type Step } from '@services/goals/types'

const workable = (step: Step) => step.state === 'open' || step.state === 'started' || step.state === 'retry'

/**
 * Up next (PN-02): a step sent back, else the open step due soonest, else the first open step; else the first
 * not done. Only a suggestion: the learner can do open steps in any order.
 */
export function nextStep(goal: Goal) {
  const steps = goalSteps(goal)
  const open = steps.filter(workable)
  const sentBack = open.find((step) => step.status === 'changes_requested')
  if (sentBack) return sentBack
  const dated = open.filter((step) => step.due_date).sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)))
  return dated[0] || open[0] || steps.find((step) => step.state !== 'done')
}

