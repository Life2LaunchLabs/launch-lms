import type { StepDraft } from '@components/Goals/edit/StepEditor'
import { documentSteps } from '@components/Plans/editor/documentOps'
import type { TemplateDocument, TemplateStep } from '@services/goals/types'
import { inOrgWords } from '@/lib/people'
import { plural } from './planVersions'

type Settings = Pick<StepDraft, 'completed_by' | 'review_required'>

/** Who marks a step done and whether it is reviewed, in a line (PB-10, PB-11). */
export const staffLine = (step: Settings) => step.completed_by === 'staff' ? 'Staff mark it done'
  : step.review_required ? inOrgWords('The learner marks it done · reviewed before it counts') : inOrgWords('The learner marks it done')

/** When a step opens and when it's due, in a line (PB-15): "Opens after Pick three careers · due week 2 of 6". */
export function timingLine(step: Pick<StepDraft, 'after' | 'due_week'>, titleOf: (key: string) => string, stageWeeks: number | null) { // eslint-disable-line no-unused-vars
  const opens = step.after?.length ? `Opens after ${step.after.length === 1 ? titleOf(step.after[0]) || 'another step' : plural(step.after.length, 'step')}` : 'Opens with the stage'
  return step.due_week ? `${opens} · due week ${step.due_week}${stageWeeks ? ` of ${stageWeeks}` : ''}` : opens
}

/**
 * The steps a step can wait on (PB-15): those in its own stage or an earlier one. A new step not saved yet goes by
 * the stage it's being added to.
 */
export function afterChoices(document: TemplateDocument, stepKey: string | undefined, stageKey?: string | null) {
  const steps = documentSteps(document)
  const own = steps.find((item) => item.step.key === stepKey)?.stage.key ?? stageKey
  const last = document.stages.findIndex((stage) => stage.key === own)
  const allowed = new Set(document.stages.slice(0, last < 0 ? document.stages.length : last + 1).map((stage) => stage.key))
  return steps.filter(({ step, stage }) => step.key && step.key !== stepKey && allowed.has(stage.key)).map(({ step }) => ({ id: step.key as string, title: step.title }))
}

export type StepTag = { key: string; label: string; tone?: 'warn' | 'brand' }

/**
 * What a closed step row shows beside its line (PB-20): its staff settings, outcome, requirements and checks. A
 * Complete… step whose plan learners can no longer find in Discover is marked to check (PB-34).
 */
export function stepTags(step: TemplateStep, findablePlans?: Set<string> | null): StepTag[] {
  const config = (step.config || {}) as { outcome?: unknown; moved?: unknown; kind?: string; template_uuid?: string | null }
  const planLeft = step.type === 'complete' && config.kind === 'plan' && !!config.template_uuid && !!findablePlans && !findablePlans.has(config.template_uuid)
  return [
    (step.type === 'step' && config.moved) || planLeft ? { key: 'check', label: 'Check', tone: 'warn' as const } : null,
    step.completed_by === 'staff' ? { key: 'staff', label: 'Staff marks done' } : null,
    step.review_required ? { key: 'review', label: 'Reviewed', tone: 'brand' as const } : null,
    (step.type === 'step' || step.type === 'activity') && config.outcome ? { key: 'portfolio', label: 'Portfolio', tone: 'brand' as const } : null,
    step.requirement_node_uuids?.length ? { key: 'reqs', label: plural(step.requirement_node_uuids.length, 'requirement') } : null,
    step.staff_guide || step.staff_materials?.length ? { key: 'guide', label: 'Staff guide' } : null,
  ].filter((tag): tag is StepTag => Boolean(tag))
}
