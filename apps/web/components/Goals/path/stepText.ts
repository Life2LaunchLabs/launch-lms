import type { StepAggregate } from '@services/goals/admin'
import type { NodeState, Step } from '@services/goals/types'
import { stepDefinition } from '../steps'
import { sentLine } from '../steps/StepPortfolio'

import { tr } from '@/lib/tr'
const DAY = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })
const DAY_YEAR = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' })

export function shortDate(value?: string | null) {
  if (!value) return ''
  const date = new Date(`${String(value).slice(0, 10)}T12:00:00`)
  if (Number.isNaN(date.getTime())) return ''
  return (date.getFullYear() === new Date().getFullYear() ? DAY : DAY_YEAR).format(date)
}

/** The sentence a locked step shows when it's opened. */
export function lockedSentence(step: Step) {
  const reason = step.locked_reason
  if (!reason) return ''
  if (reason.kind === 'opens') return `This opens on ${shortDate(reason.date)}.`
  if (reason.kind === 'closed') return `This closed on ${shortDate(reason.date)}. Message your staff if you still need to hand it in.`
  if (reason.kind === 'after') return `Finish ${reason.title} first, then this opens.`
  if (reason.kind === 'stage') return reason.date ? `This opens when ${reason.title} starts on ${shortDate(reason.date)}.` : `This opens when the goal moves on to ${reason.title}.`
  return tr('lit.step_text.someone_helping_with_this_goal', 'Someone helping with this goal has put this step on hold.')
}

/** A step sent back: "Ms. Rivera: add what surprised you", or just that it needs another go. */
export function sentBackLine(step: Step) {
  const note = (step.reviewer_note || '').trim().split('\n')[0]
  if (!note) return tr('lit.step_text.needs_another_go', 'Needs another go')
  return step.sent_back_by?.name ? `${step.sent_back_by.name}: ${note}` : note
}

/** One short line under a step's title: why it's closed, where it stands, or when it's due; empty when none applies. */
export function statusLine(step: Step) {
  if (step.state === 'locked') {
    const reason = step.locked_reason
    if (reason?.kind === 'opens') return `Opens ${shortDate(reason.date)}`
    if (reason?.kind === 'closed') return `Closed ${shortDate(reason.date)}`
    if (reason?.kind === 'after') return `After ${reason.title}`
    if (reason?.kind === 'stage') return reason.date ? `Opens ${shortDate(reason.date)}` : `Opens with ${reason.title}`
    return reason?.kind === 'held' ? tr('lit.step_text.on_hold_for_now', 'On hold for now') : tr('lit.step_text.not_open_yet', 'Not open yet')
  }
  // A done step that went into the portfolio says where (PN-34).
  if (step.state === 'done' && sentLine(step)) return sentLine(step)
  if (step.state === 'done') return step.status === 'excused' ? tr('lit.step_text.excused', 'Excused') : step.completed_at ? `Done ${shortDate(step.completed_at)}` : tr('lit.goal_story_player.done', 'Done')
  // Waiting on review says who is reviewing (PN-52); sent back shows the reviewer's note on the path (PN-51).
  if (step.state === 'waiting') return step.reviewer?.name ? tr('lit.step_text.name_is_reviewing', '{{name}} is reviewing', { name: step.reviewer.name }) : tr('lit.step_text.waiting_on_review', 'Waiting on review')
  if (step.state === 'retry') return sentBackLine(step)
  const own = stepDefinition(step.type).statusLine?.(step as never)
  const due = step.due_date ? `Closes ${shortDate(step.due_date)}` : ''
  if (own) return due ? `${own} · ${due.toLowerCase()}` : own
  // An open step with no date and nothing of its own to say needs no line at all.
  return due
}

/** A step's line across a cohort: how many are done, then whatever is left for staff. */
export function aggregateLine(aggregate: StepAggregate) {
  const parts = [`${aggregate.done} of ${aggregate.total} done`]
  if (aggregate.to_grade) parts.push(`${aggregate.to_grade} to grade`)
  else if (aggregate.handed_in) parts.push(`${aggregate.handed_in} handed in`)
  if (aggregate.not_handed_in) parts.push(`${aggregate.not_handed_in} not handed in`)
  if (aggregate.to_settle) parts.push(`${aggregate.to_settle} to settle`)
  return parts.join(' · ')
}

/** A cohort's step as a node: done once everyone is, started once anyone has, its ring as far as how many are done. */
export function aggregateNode(aggregate: StepAggregate): { state: NodeState; fraction: number } {
  if (aggregate.total && aggregate.done >= aggregate.total) return { state: 'done', fraction: 1 }
  return { state: aggregate.done || aggregate.handed_in ? 'started' : 'open', fraction: aggregate.total ? aggregate.done / aggregate.total : 0 }
}
