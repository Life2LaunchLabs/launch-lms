import type { LifeDoc, Phase } from '@services/life/life'
import type { GoalSummary } from '@services/goals/types'
import { phaseOfGoal } from '@components/Goals/learner/phases'
import type { Threshold } from '@services/life/thresholds'
import type { ThresholdSection } from '@components/Plans/threshold-parts/sections'
import { activityText, livingLabel } from '@components/Goals/phases/setup'
import { tr } from '@/lib/tr'

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)
const kinds = (p: Phase) => new Set((p.activities || []).map((a) => a.kind))

/**
 * What changes from the current phase to an option, in a few words (TR-10): never a count. "Move out, start
 * working" from where the learner lives and what they do.
 */
export function changesText(current: Phase, option: Phase): string {
  const parts = changeParts(current, option)
  if (!parts.length) parts.push(tr('plans.threshold.change.same', 'much like now'))
  const text = parts.slice(0, 3).join(', ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Each thing that changes from the current phase to an option, in words, most telling first (TR-10, TR-21). */
export function changeParts(current: Phase, option: Phase): string[] {
  const parts: string[] = []
  if (option.living && option.living !== current.living) {
    parts.push(option.living === 'family' ? tr('plans.threshold.change.home', 'live at home') : current.living === 'family' ? tr('plans.threshold.change.move_out', 'move out') : lower(livingLabel(option.living)))
  } else if (option.place && option.place !== current.place) {
    parts.push(tr('plans.threshold.change.move_to', 'move to {{place}}', { place: option.place_label || option.place }))
  }
  const now = kinds(current), then = kinds(option)
  const doing = activityText(option.activities?.[0])
  if (then.has('working') && !now.has('working')) parts.push(tr('plans.threshold.change.earn', 'start earning'))
  if (then.has('learning') && doing && doing !== activityText(current.activities?.[0])) parts.push(lower(doing))
  else if (then.has('learning') && !now.has('learning') && !doing) parts.push(tr('plans.threshold.change.school', 'go back to school'))
  if (!then.has('learning') && now.has('learning')) parts.push(tr('plans.threshold.change.no_school', 'no school'))
  return parts
}

/**
 * Goals the chosen option suggests, from what changes (TR-13): moving out, a new place, school and work. The
 * learner adds one in one step; nothing is added for them.
 */
export function goalIdeas(current: Phase, choice: Phase): string[] {
  const ideas: string[] = []
  if (choice.living && choice.living !== 'family' && current.living === 'family') {
    ideas.push(tr('plans.threshold.idea.deposit', 'Save for a deposit and first month'))
    ideas.push(tr('plans.threshold.idea.cook', 'Cook five cheap meals on my own'))
  }
  if (choice.place && choice.place !== current.place) ideas.push(tr('plans.threshold.idea.place', 'Find a place to live in {{place}}', { place: choice.place_label || choice.place }))
  for (const a of choice.activities || []) {
    if (a.kind === 'learning') ideas.push(a.school ? tr('plans.threshold.idea.apply_school', 'Apply to {{school}}', { school: a.school }) : tr('plans.threshold.idea.pick_school', 'Pick a school and apply'))
    if (a.kind === 'working') ideas.push(a.career_title ? tr('plans.threshold.idea.apply_job', 'Find openings for {{job}} and apply', { job: lower(a.career_title.split(/,| and /)[0].trim()) }) : tr('plans.threshold.idea.find_job', 'Find a job to start with'))
  }
  ideas.push(tr('plans.threshold.idea.getting_around', 'Work out how I’ll get around'))
  return [...new Set(ideas)].slice(0, 4)
}

/** What the learner finished, said under the furthest open section when the next one can unlock (TR-03). */
export function unlockLine(next: ThresholdSection, t: Threshold, choiceTitle?: string): string {
  if (next === 'analysis') return t.check_ins.length === 1 ? tr('plans.threshold.ready.analysis_one', 'You checked in. Ready to dig in?') : tr('plans.threshold.ready.analysis', 'You’ve checked in {{count}} times. Ready to dig in?', { count: t.check_ins.length })
  if (next === 'synthesis') return tr('plans.threshold.ready.synthesis', '{{count}} questions answered. They’ll help sort your options.', { count: t.questions.filter((q) => q.answer.trim()).length })
  if (next === 'valuing') return tr('plans.threshold.ready.valuing', '{{count}} options ready. Time to weigh them up.', { count: t.options.filter((o) => !o.set_aside).length || t.options.length })
  return tr('plans.threshold.ready.execution', 'You chose {{title}}. Let’s get you ready.', { title: choiceTitle || '' })
}

/** "1st", "2nd", "3rd" for an option's place in the learner's ranking. */
export function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] || 'th'
  return `${n}${s}`
}

/** How long until the change, from the month after the phase ends (YYYY-MM): "6 months to go", "This month". */
export function timeToGo(ends: string | null | undefined, today = new Date()): string {
  if (!ends) return ''
  const [y, m] = ends.split('-').map(Number)
  const months = (y - today.getFullYear()) * 12 + (m - 1 - today.getMonth())
  if (months < 0) return tr('plans.threshold.already', 'It’s already here')
  if (months === 0) return tr('plans.threshold.this_month', 'This month')
  return months === 1 ? tr('plans.threshold.one_month', '1 month to go') : tr('plans.threshold.months', '{{count}} months to go', { count: months })
}

/** A short date for a check-in: "Today" or "Nov 18". */
export function shortDay(iso: string, today = new Date()): string {
  const d = new Date(iso)
  if (d.toDateString() === today.toDateString()) return tr('plans.threshold.today', 'Today')
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

/** TR-14: every threshold goal is done. */
export const allGoalsDone = (goals: { done: number; total: number }[]) => goals.length > 0 && goals.every((g) => g.total > 0 && g.done >= g.total)

/**
 * TR-12, TR-18: the threshold's goal rows. A goal the viewer can't read (a parent's read-only view has no goal names)
 * is left out, never shown as a row without a name.
 */
export function goalViews(entries: { goal_uuid: string; flagged: boolean }[], goals: GoalSummary[]) {
  const byUuid = new Map(goals.map((g) => [g.goal_uuid, g]))
  return entries.flatMap((e) => { const g = byUuid.get(e.goal_uuid)
    return g?.title ? [{ goal_uuid: e.goal_uuid, title: g.title, done: g.progress?.done || 0, total: g.progress?.total || 0, flagged: e.flagged }] : [] })
}

/**
 * TR-12: the goals Add a goal offers under "Goals you already have": every open goal the phase page shows for this
 * phase, including a goal filed in no phase (it follows the phase the learner is in), less those already in the threshold.
 */
export function pickableGoals(doc: LifeDoc | null | undefined, phaseId: string, goals: GoalSummary[], inThreshold: Set<string>, today = new Date()): { goal_uuid: string; title: string }[] {
  return goals
    .filter((g) => g.is_subject && g.target_kind !== 'group' && !g.unnamed && !['pending', 'draft', 'finished', 'archived'].includes(g.status))
    .filter((g) => !inThreshold.has(g.goal_uuid) && phaseOfGoal(doc, g.goal_uuid, today) === phaseId)
    .map((g) => ({ goal_uuid: g.goal_uuid, title: g.title }))
}
