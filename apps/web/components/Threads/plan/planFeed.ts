import { tr } from '@/lib/tr'
import { firstNameOf } from '@/lib/names'
import { stepDotState, type ActivityLineProps } from '@components/Threads/library/StepItem'
import type { ChatMessage, ProgressCard } from '@services/connect/connect'
import type { PlanStepItem } from '@services/connect/planThread'

export type StepEvent = ProgressCard['events'][number]['event']

/** What happened to a step, as its row says it. */
export function eventLabel(event: StepEvent): string {
  const labels: Record<StepEvent, () => string> = {
    finished: () => tr('threads.feed.finished', 'Finished'),
    turned_in: () => tr('threads.feed.turned_in', 'Turned in'),
    approved: () => tr('threads.feed.approved', 'Approved'),
    changes: () => tr('threads.feed.changes', 'Changes asked'),
    marked_done: () => tr('threads.feed.marked_done', 'Marked done'),
    excused: () => tr('threads.feed.excused', 'Excused'),
  }
  return (labels[event] || labels.finished)()
}

/** A step's status in words, for a row whose latest line is a message. */
export function statusLabel(status: string): string {
  if (status === 'completed') return tr('threads.feed.done', 'Done')
  if (status === 'excused') return tr('threads.feed.excused', 'Excused')
  if (status === 'submitted') return tr('threads.feed.to_review', 'To review')
  if (status === 'changes_requested') return tr('threads.feed.changes', 'Changes asked')
  if (status === 'in_progress') return tr('threads.feed.in_progress', 'In progress')
  return tr('threads.feed.not_started', 'Not started')
}

/** "You" or the person's first name. */
export function who(message: Pick<ChatMessage, 'mine' | 'sender'>): string {
  return message.mine ? tr('threads.feed.you', 'You') : firstNameOf(message.sender?.name) || tr('threads.feed.someone', 'Someone')
}

/** "turned in 6 steps", "approved a step", "asked for changes on 2 steps". */
export function verbPhrase(event: StepEvent | 'wrote' | 'updated', count: number): string {
  const one = count === 1
  switch (event) {
    case 'finished': return one ? tr('threads.feed.v_finished_one', 'finished a step') : tr('threads.feed.v_finished', 'finished {{count}} steps', { count })
    case 'turned_in': return one ? tr('threads.feed.v_turned_in_one', 'turned in a step') : tr('threads.feed.v_turned_in', 'turned in {{count}} steps', { count })
    case 'approved': return one ? tr('threads.feed.v_approved_one', 'approved a step') : tr('threads.feed.v_approved', 'approved {{count}} steps', { count })
    case 'changes': return one ? tr('threads.feed.v_changes_one', 'asked for changes on a step') : tr('threads.feed.v_changes', 'asked for changes on {{count}} steps', { count })
    case 'marked_done': return one ? tr('threads.feed.v_marked_one', 'marked a step done') : tr('threads.feed.v_marked', 'marked {{count}} steps done', { count })
    case 'excused': return one ? tr('threads.feed.v_excused_one', 'excused a step') : tr('threads.feed.v_excused', 'excused {{count}} steps', { count })
    case 'wrote': return one ? tr('threads.feed.v_wrote_one', 'wrote about a step') : tr('threads.feed.v_wrote', 'wrote about {{count}} steps', { count })
    default: return one ? tr('threads.feed.v_updated_one', 'updated a step') : tr('threads.feed.v_updated', 'updated {{count}} steps', { count })
  }
}

export type ActivityRow = ActivityLineProps & { key: string; step_uuid: string }

export type FeedEntry =
  | { kind: 'message'; key: string; at: string; message: ChatMessage }
  | { kind: 'started'; key: string; at: string; message: ChatMessage }
  | { kind: 'activity'; key: string; at: string; event: string; message: ChatMessage; lines: ActivityRow[] }

const isProgress = (message: ChatMessage): message is ChatMessage & { card: ProgressCard } => message.kind === 'card' && message.card?.type === 'plan_progress'

/**
 * A room's feed (CN-35): messages that aren't about a step, and each step once, at its newest activity. Steps whose newest
 * activity is the same update (one person, one action, the same moment) are gathered into one item with a line per step.
 * Progress shows nowhere in the feed: only at the top of the thread (CN-44).
 */
export function buildPlanFeed(messages: ChatMessage[], items: PlanStepItem[], onOpen?: (stepUuid: string) => void): FeedEntry[] { // eslint-disable-line no-unused-vars
  const entries: FeedEntry[] = messages.map((message) => isProgress(message) && message.card.started && !message.card.events?.length
    ? { kind: 'started', key: message.message_uuid, at: message.creation_date, message }
    : { kind: 'message', key: message.message_uuid, at: message.creation_date, message })
  const groups = new Map<string, PlanStepItem[]>()
  for (const item of items) groups.set(item.latest.message_uuid, [...(groups.get(item.latest.message_uuid) || []), item])
  for (const [uuid, group] of groups) {
    const latest = group[0].latest
    const events = group.map((item) => item.event?.event).filter(Boolean) as StepEvent[]
    const same = events.length === group.length && events.every((event) => event === events[0])
    const action: StepEvent | 'wrote' | 'updated' = same ? events[0] : events.length ? 'updated' : 'wrote'
    const lines: ActivityRow[] = group.map((item) => ({
      key: item.step_uuid, step_uuid: item.step_uuid, title: item.title, state: stepDotState(item.status),
      label: item.event ? eventLabel(item.event.event) : statusLabel(item.status),
      latest: item.event ? item.event.note || null : item.latest.preview,
      onOpen: onOpen ? () => onOpen(item.step_uuid) : undefined,
    }))
    const at = group.reduce((newest, item) => item.at > newest ? item.at : newest, group[0].at)
    entries.push({ kind: 'activity', key: `activity:${uuid}`, at, event: `${who(latest)} ${verbPhrase(action, group.length)}`, message: latest, lines })
  }
  return entries.sort((a, b) => a.at.localeCompare(b.at))
}

/** In one step's view (CN-38, CN-43): an update is a dated line of plain text, and a note given with a review is that person's message. */
export function stepLine(message: ChatMessage): { text: string; note: string | null } | null {
  if (!isProgress(message)) return null
  const event = message.card.events?.[0]
  if (!event) return message.card.started ? { text: `${who(message)} ${tr('threads.feed.started_plan', 'started the plan')}`, note: null } : null
  const verbs: Record<StepEvent, () => string> = {
    finished: () => tr('threads.feed.s_finished', 'finished it'),
    turned_in: () => tr('threads.feed.s_turned_in', 'turned it in'),
    approved: () => tr('threads.feed.s_approved', 'approved it'),
    changes: () => tr('threads.feed.s_changes', 'asked for changes'),
    marked_done: () => tr('threads.feed.s_marked', 'marked it done'),
    excused: () => tr('threads.feed.s_excused', 'excused it'),
  }
  return { text: `${who(message)} ${(verbs[event.event] || verbs.finished)()}`, note: event.note || null }
}
