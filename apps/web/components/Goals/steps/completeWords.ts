import type { CompleteConfig, PhaseTarget, PortfolioPart, Step } from '@services/goals/types'

// The words of a Complete… step (PL-12), kept apart from its components so they can be tested.

export type CompleteChoice<T extends string> = { key: T; label: string; hint: string; counted: boolean }

/** What a step can ask for in the portfolio (PB-39): experiences and projects are counted; What I'm like is filled in. */
export const PORTFOLIO_CHOICES: Array<CompleteChoice<PortfolioPart>> = [
  { key: 'timeline', label: 'Experiences', hint: 'Add experiences to their timeline', counted: true },
  { key: 'projects', label: 'Projects', hint: 'Add projects to their portfolio', counted: true },
  { key: 'results', label: 'What I’m like', hint: 'Fill in their What I’m like section', counted: false },
]

/** What a step can ask for in the phase (PB-39): its budget, resources saved to it (counted), or the next phase. */
export const PHASE_CHOICES: Array<CompleteChoice<PhaseTarget>> = [
  { key: 'budget', label: 'Budget', hint: 'Set up this phase’s budget', counted: false },
  { key: 'resources', label: 'Saved resources', hint: 'Save resources to this phase', counted: true },
  { key: 'next_phase', label: 'Next phase', hint: 'Add the next phase to their roadmap', counted: false },
]

/** Whether what the step asks for is counted, so it takes "at least" a number and can count only new ones (PB-39). */
export function isCounted(config: CompleteConfig): boolean {
  if (config.kind === 'portfolio') return PORTFOLIO_CHOICES.some((choice) => choice.key === config.part && choice.counted)
  if (config.kind === 'phase') return config.target === 'resources'
  return false
}

const some = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

/** What the step has picked, so far: nothing, the kind, or the thing to finish. */
export function isPicked(config: CompleteConfig): boolean {
  return config.kind === 'plan' ? Boolean(config.template_uuid) : config.kind === 'portfolio' ? Boolean(config.part) : Boolean(config.target)
}

/**
 * The title a Complete… step gets from what it asks for (PB-33): "Add 2 experiences to your timeline", or for a plan
 * "Earn the … badge" when it earns one and "Finish … first" when it doesn't. Builders can change it.
 */
export function completeTitle(config: CompleteConfig, plan?: { title: string; badge?: boolean | { name?: string } | null } | null): string {
  const count = Math.max(1, config.count || 1)
  if (config.kind === 'plan') {
    if (!plan) return ''
    const badgeName = typeof plan.badge === 'object' && plan.badge?.name ? plan.badge.name : plan.title
    return plan.badge ? `Earn the ${badgeName} badge` : `Finish ${plan.title} first`
  }
  if (config.kind === 'portfolio') {
    if (config.part === 'timeline') return `Add ${some(count, 'experience', 'experiences')} to your timeline`
    if (config.part === 'projects') return `Add ${some(count, 'project', 'projects')} to your portfolio`
    if (config.part === 'results') return 'Fill in your What I’m like section'
    return ''
  }
  if (config.target === 'budget') return 'Set up this phase’s budget'
  if (config.target === 'resources') return `Save ${some(count, 'resource', 'resources')} to this phase`
  if (config.target === 'next_phase') return 'Add your next phase to your roadmap'
  return ''
}

/** What the other plan takes, in a line (PB-35): "3 stages, about 4 weeks". */
export function planTakes(plan: { stages?: Array<unknown> | number; weeks?: number } | null | undefined): string {
  if (!plan) return ''
  const stages = typeof plan.stages === 'number' ? plan.stages : plan.stages?.length || 0
  return [stages ? some(stages, 'stage', 'stages') : '', plan.weeks ? `about ${some(plan.weeks, 'week', 'weeks')}` : ''].filter(Boolean).join(', ')
}

/** How far along the learner's own goal for the other plan is (PB-37), for the step's progress bar. */
export function planProgress(step: Pick<Step, 'reference'>): { stage: string; steps: string; fraction: number } | null {
  const goal = step.reference?.goal
  if (!goal) return null
  return {
    stage: goal.stage_count > 1 ? `Stage ${goal.stage_index} of ${goal.stage_count}${goal.stage_title ? ` · ${goal.stage_title}` : ''}` : goal.stage_title,
    steps: `${goal.done} of ${some(goal.total, 'step', 'steps')}`,
    fraction: goal.total ? goal.done / goal.total : 0,
  }
}

/** The builder's step line for a Complete… step (PB-20): what it asks for, in a few words. */
export function completeBuilderLine(config: CompleteConfig): string {
  const count = Math.max(1, config.count || 1)
  const fresh = config.only_new ? ' · only new ones' : ''
  if (config.kind === 'plan') return 'Requires a plan · finishes on its own'
  if (config.kind === 'portfolio') {
    const choice = PORTFOLIO_CHOICES.find((item) => item.key === config.part)
    if (!choice) return 'Portfolio'
    const counted = config.part === 'projects' ? some(count, 'project', 'projects') : some(count, 'experience', 'experiences')
    return choice.counted ? `Portfolio · at least ${counted}${fresh}` : `Portfolio · ${choice.label}`
  }
  const choice = PHASE_CHOICES.find((item) => item.key === config.target)
  if (!choice) return 'This phase'
  return choice.counted ? `This phase · at least ${count} saved${fresh}` : `This phase · ${choice.label.toLowerCase()}`
}

/** What happens when a learner gets started on another plan (PB-36), as the confirm sheet says it. */
export const startWords = (phase: string | null | undefined, badge: boolean) => (
  `It goes in ${phase ? `your phase, ${phase},` : 'your current phase'} as its own goal. Work on it there. This plan shows how it’s going and finishes this step when you ${badge ? 'earn the badge' : 'finish it'}.`)

/**
 * Whether a Complete… step's title should follow a new choice (PB-33): it does while the builder hasn't written their
 * own, that is while it is empty or still the title the step's previous choice would get.
 */
export function followsChoice(current: string, ...suggested: Array<string | null | undefined>): boolean {
  const title = current.trim()
  return !title || suggested.some((item) => Boolean(item) && item === title)
}
