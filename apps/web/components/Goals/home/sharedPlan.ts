import type { SharedPlanPreview, SharedPlanStep } from '@services/goals/sharing'
import { tr } from '@/lib/tr'

/** What finishing a step takes, in a word or two under its name (PN-03, PN-07); nothing for a step you just do. */
export function takesLabel(step: Pick<SharedPlanStep, 'takes'>): string {
  const words: Record<string, string> = {
    file: tr('goals.shared_plan.files', 'Files'), photo: tr('goals.shared_plan.photos', 'Photos'),
    text: tr('goals.shared_plan.written_answer', 'Written answer'), date: tr('goals.shared_plan.a_date', 'A date'),
  }
  return [...new Set(step.takes.map((part) => words[part.kind]).filter(Boolean))].join(' · ')
}

/** "3 stages · 11 steps": what the plan holds, at a glance. */
export function planSize(preview: Pick<SharedPlanPreview, 'stages' | 'step_count'>): string {
  const stages = preview.stages.filter((stage) => stage.title).length
  const steps = preview.step_count === 1 ? tr('goals.shared_plan.one_step', '1 step') : tr('goals.shared_plan.steps', '{{count}} steps', { count: preview.step_count })
  if (stages < 2) return steps
  return tr('goals.shared_plan.stages_and_steps', '{{stages}} stages · {{steps}}', { stages, steps })
}

/** Who shared it, as the note at the top says it. */
export function sharedByLine(preview: Pick<SharedPlanPreview, 'shared_by' | 'organization'>): string {
  const who = preview.shared_by?.name || preview.organization?.name
  return who
    ? tr('goals.shared_plan.shared_by', '{{who}} shared this plan with you. Read it first; nothing is added until you say so.', { who })
    : tr('goals.shared_plan.shared_with_you_note', 'This plan was shared with you. Read it first; nothing is added until you say so.')
}

export function initials(name: string | undefined | null): string {
  return (name || '').split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]?.toUpperCase()).join('') || '?'
}
