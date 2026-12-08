import { stepDefinition } from '@components/Goals/steps'
import { guessStepIcon, stepIconOf } from '@components/Goals/steps/stepIcons'
import { completeBuilderLine } from '@components/Goals/steps/completeWords'
import type { CompleteConfig, StepKindConfig, StepPart, TemplateStep } from '@services/goals/types'
import { plural } from './planVersions'

/** A part as the builder's step row names it: "Photo", "2 files", "Written answer", "Checkbox". */
function partWord(part: StepPart) {
  const many = (part.min || 1) > 1
  if (part.kind === 'file') return many ? `${part.min} files` : 'File'
  if (part.kind === 'photo') return many ? `${part.min} photos` : 'Photo'
  if (part.kind === 'text') return 'Written answer'
  if (part.kind === 'check') return 'Checkbox'
  return ''
}

const BUILT_IN: Record<string, string> = { welcome: 'Welcome, done at sign-up', pathway_profiler: 'Pathway profiler', interest_quiz: 'Interest quiz', picture_sort: 'Picture sort' }

/**
 * The line under a step in the plan builder: what it asks for and when it's due, so a builder sees the
 * plan at a glance ("Photo · Written answer · due week 2"). A step that asks for nothing says so.
 */
export function builderStepLine(step: Pick<TemplateStep, 'type' | 'config' | 'completed_by' | 'due_week' | 'after'>): string {
  const bits: string[] = []
  if (step.type === 'step') {
    const config = (step.config || {}) as StepKindConfig
    const asked = (config.parts || []).filter((part) => part?.kind !== 'date').map(partWord).filter(Boolean)
    const looks = (config.look_at || []).length
    bits.push(...asked)
    if (looks) bits.push(plural(looks, 'thing') + ' to look at')
    if (!asked.length && !looks) bits.push(step.completed_by === 'staff' ? 'Nothing to hand in' : 'Done from the path')
  } else if (step.type === 'activity') {
    const config = (step.config || {}) as { builtin?: string | null; coach?: boolean | null }
    bits.push(config.builtin ? `Built-in activity · ${BUILT_IN[config.builtin] || 'plays in the app'}` : config.coach ? 'Coach activity' : 'Activity · plays in the app')
  } else if (step.type === 'complete') {
    bits.push(completeBuilderLine((step.config || { kind: 'plan' }) as CompleteConfig))
  } else {
    bits.push(stepDefinition(step.type).label)
  }
  if (step.due_week) bits.push(`due week ${step.due_week}`)
  if (step.after?.length) bits.push(`after ${plural(step.after.length, 'step')}`)
  return bits.join(' · ')
}

/** A step's mark in the builder: the one chosen, else one picked from its title (PB-02), else its kind's. */
export function builderStepIcon(step: Pick<TemplateStep, 'type' | 'title' | 'config'>) {
  const fallback = stepDefinition(step.type).icon
  if (step.type !== 'step') return fallback
  const chosen = (step.config as StepKindConfig | undefined)?.icon
  return stepIconOf(chosen || guessStepIcon(step.title || '')) || fallback
}
