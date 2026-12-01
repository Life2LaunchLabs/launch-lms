import { tr } from '@/lib/tr'
import { firstNameOf } from '@/lib/names'
import type { ActivityLineProps, StepDotState } from '@components/Threads/library/StepItem'
import { verbPhrase } from '@components/Threads/plan/planFeed'
import type { AssignmentStep } from '@services/assignments/assignments'
import type { GroupStepLine } from '@services/school/threads'

/** Up to this many learners, a line names them instead of counting them (CN-95). */
export const NAMED_UP_TO = 3

const LEARNER_EVENTS = new Set(['finished', 'turned_in'])

/** "Maya", "Maya and Jordan", "Maya, Jordan and Ana". */
export function nameList(names: string[]): string {
  return names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} ${tr('threads.group.and', 'and')} ${names[names.length - 1]}`
}

const learnerWord = (count: number) => count === 1 ? tr('threads.group.learner', 'learner') : tr('threads.group.learners', 'learners')

/** Who a line is about: the learners' first names when few, else how many. */
function whoOf(line: GroupStepLine): string {
  return line.count <= NAMED_UP_TO && line.learners.length === line.count ? nameList(line.learners.map((person) => firstNameOf(person.name))) : `${line.count} ${learnerWord(line.count)}`
}

function staffOf(line: GroupStepLine, meId?: number): string {
  return line.by && line.by.id === meId ? tr('threads.group.you', 'You') : firstNameOf(line.by?.name) || tr('threads.group.staff', 'Staff')
}

/** A group step's update as one line (CN-95): "6 learners turned it in", "Maya and Jordan finished it", "You approved it for Maya". */
export function groupLineText(line: GroupStepLine, meId?: number): string {
  const who = whoOf(line)
  if (line.event === 'finished') return tr('threads.group.l_finished', '{{who}} finished it', { who })
  if (line.event === 'turned_in') return tr('threads.group.l_turned_in', '{{who}} turned it in', { who })
  const staff = staffOf(line, meId)
  if (line.event === 'approved') return tr('threads.group.l_approved', '{{staff}} approved it for {{who}}', { staff, who })
  if (line.event === 'changes') return tr('threads.group.l_changes', '{{staff}} asked {{who}} for changes', { staff, who })
  if (line.event === 'marked_done') return tr('threads.group.l_marked', '{{staff}} marked it done for {{who}}', { staff, who })
  return tr('threads.group.l_excused', '{{staff}} excused {{who}}', { staff, who })
}

/** Whether a line opens to the names behind its count. */
export const opensToNames = (line: GroupStepLine) => line.count > NAMED_UP_TO

const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })

/** "9:44 AM", or "8:02–9:44 AM" for updates over a while. */
export function timeRange(first: string, last: string): string {
  const [a, b] = [clock(first), clock(last)]
  if (a === b) return b
  const [aTime, aHalf] = a.split(' ')
  const [bTime, bHalf] = b.split(' ')
  return aHalf === bHalf ? `${aTime}–${bTime} ${bHalf}` : `${a}–${b}`
}

/** A step's dot for the whole group: done when everyone is, waiting for review, past due, or still open. */
export function groupDot(counts: { done: number; total: number; toReview: number; pastDue: number }): StepDotState {
  if (counts.total && counts.done >= counts.total) return 'done'
  if (counts.toReview) return 'review'
  if (counts.pastDue) return 'changes'
  return 'open'
}

export type GroupActivity = { key: string; at: string; event: string; who?: string; action?: GroupStepLine['event'] | 'wrote'; lines: Array<ActivityLineProps & { key: string }> }

/**
 * CN-91: the group thread like a learner's plan thread (CN-35, CN-44): each step once, at its newest activity (an update
 * or a message about it), in the same kind of item with done out of total, to review and past due. Steps nothing has
 * happened on yet aren't in the feed; the step picker reaches them.
 */
export function groupFeed({ steps, total, ended, toReview, pastDue, latest, activity, meId, onOpen }: {
  steps: AssignmentStep[]
  total: number
  ended: boolean
  toReview: Record<string, number>
  /** Past-due learners by step key. */
  pastDue: Record<string, number>
  latest: Record<string, { who: string | null; text: string; at: string }>
  activity: Record<string, GroupStepLine[]>
  meId?: number
  onOpen?: (stepKey: string) => void // eslint-disable-line no-unused-vars
}): GroupActivity[] {
  const items: GroupActivity[] = []
  for (const step of steps) {
    const update = (activity[step.key] || []).at(-1)
    const message = latest[step.key]
    if (!update && !message) continue
    const byMessage = Boolean(message && (!update || message.at > update.last_at))
    const at = byMessage ? message!.at : update!.last_at
    const who = byMessage ? message!.who || tr('threads.group.someone', 'Someone') : LEARNER_EVENTS.has(update!.event) ? whoOf(update!) : staffOf(update!, meId)
    const action = byMessage ? 'wrote' as const : update!.event
    const counts = { done: step.counts.done, total, toReview: toReview[step.key] ?? step.counts.review, pastDue: ended ? 0 : pastDue[step.key] ?? step.counts.behind }
    items.push({ key: `step:${step.key}`, at, event: `${who} ${verbPhrase(action, 1)}`, who, action, lines: [{
      key: step.key, title: step.title, state: groupDot(counts),
      latest: byMessage ? message!.text : null,
      progress: counts, onOpen: onOpen ? () => onOpen(step.key) : undefined,
    }] })
  }
  // Like CN-35: steps the same people updated the same way within a few hours are one item, a line per step.
  const gathered: GroupActivity[] = []
  for (const item of items.sort((a, b) => a.at.localeCompare(b.at))) {
    const last = gathered.at(-1)
    if (last && last.who === item.who && last.action === item.action && Date.parse(item.at) - Date.parse(last.at) <= GATHER_MS) {
      last.lines.push(...item.lines)
      last.at = item.at
      last.event = `${last.who} ${verbPhrase(last.action!, last.lines.length)}`
    } else gathered.push({ ...item, lines: [...item.lines] })
  }
  return gathered
}

const GATHER_MS = 6 * 60 * 60 * 1000

/**
 * CN-96: where a learner opened from a group's thread lands: on an assignment, their plan from it and the step it was
 * about (the person view settles on both); always with a way back to the group (CN-110).
 */
export function personFromGroup(userId: number, groupId: number, assignment?: string | null, stepKey?: string | null) {
  return { kind: 'person' as const, userId, plan: null, assignment: assignment || null, stepKey: assignment ? stepKey || null : null, fromGroup: groupId }
}
