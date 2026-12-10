import type { PhaseGoalRow, PhaseGoalStep } from '@services/goals/home'
import { tr } from '@/lib/tr'

const atNoon = (date: string) => new Date(`${date.slice(0, 10)}T12:00:00`)

/** "Fri" for a day in the coming week, else "Thu, Feb 12"; today and the days either side as words (DEV-331). */
export function dayName(date: string, today = new Date()): string {
  const day = atNoon(date)
  const days = Math.round((day.getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12).getTime()) / 86_400_000)
  if (days === 0) return tr('goals.phase_goals.today', 'today')
  if (days === 1) return tr('goals.phase_goals.tomorrow', 'tomorrow')
  if (days === -1) return tr('goals.phase_goals.yesterday', 'yesterday')
  return Math.abs(days) < 7 ? day.toLocaleDateString(undefined, { weekday: 'short' }) : day.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
}

/** A step's status beside its goal chip: "Sent back", "Overdue since Tue", "Due Mon" or "Up next". */
export function stepStatus(step: PhaseGoalStep, today = new Date()): string {
  if (step.reason === 'sent_back') return tr('goals.phase_goals.sent_back', 'Sent back')
  if (step.reason === 'overdue') return step.due_date ? tr('plans.today.overdue_since', 'Overdue since {{day}}', { day: dayName(step.due_date, today) }) : tr('goals.phase_goals.overdue', 'Overdue')
  if (step.reason === 'due' && step.due_date) return tr('goals.phase_goals.due', 'Due {{day}}', { day: dayName(step.due_date, today) })
  return tr('goals.phase_goals.up_next', 'Up next')
}

/** Why the Start here step is first: the reviewer's words for a step sent back, else its status. */
export function startNote(step: PhaseGoalStep, today = new Date()): string {
  if (step.reason === 'sent_back' && step.note) return tr('plans.today.sent_back_note', 'Sent back: {{note}}', { note: step.note })
  return stepStatus(step, today)
}

/** A step on the Today list with the goal it belongs to. */
export interface TodayStep extends PhaseGoalStep { goal: { goal_uuid: string; title: string; icon?: string | null } }
export interface TodayDone { step_uuid: string; title: string; goal: TodayStep['goal'] }

export interface TodayList {
  /** The most pressing step, in the Start here card; null when nothing is left to do. */
  start: TodayStep | null
  /** The rest, most pressing first. */
  rest: TodayStep[]
  /** Steps finished today, for the "done today" row. */
  done: TodayDone[]
  /** "x of y done": one segment per step, filled for each finished today. */
  count: { done: number; total: number }
}

const RANK: Record<PhaseGoalStep['reason'], number> = { sent_back: 0, overdue: 1, due: 2, next: 3 }

/**
 * The phase page's one Today list (DEV-353): the steps that need the learner across their goals in the phase,
 * most pressing first: sent back, overdue (longest overdue first), due soonest, then up next (goals in their
 * phase-page order). The first one is the Start here step.
 */
export function todayList(rows: PhaseGoalRow[]): TodayList {
  // Ties keep the goals' phase-page order, then each goal's own order (the sort is stable).
  const list: TodayStep[] = rows.flatMap((row) => row.steps.map((step) => ({ ...step, goal: { goal_uuid: row.goal_uuid, title: row.title, icon: row.icon } })))
  list.sort((a, b) => RANK[a.reason] - RANK[b.reason] || (a.due_date || '9999').localeCompare(b.due_date || '9999'))
  const done = rows.flatMap((row) => (row.done_today || []).map((step) => ({ step_uuid: step.step_uuid, title: step.title, goal: { goal_uuid: row.goal_uuid, title: row.title, icon: row.icon } })))
  return { start: list[0] || null, rest: list.slice(1), done, count: { done: done.length, total: done.length + list.length } }
}
