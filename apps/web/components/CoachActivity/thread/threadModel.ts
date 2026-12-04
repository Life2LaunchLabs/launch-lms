import type { CoachScript, ScriptBeat } from '@services/coach/activityScript'
import type { ThreadEntry, ThreadFace, ThreadState } from '@services/coach/activityThread'
import { tr } from '@/lib/tr'

/** A card in the gallery: the picture or question card, where it last came down, and what Coach said with it. */
export type GalleryEntry = { beatId: string; kind: 'media' | 'card'; entryId: string; coachLine: string; face?: ThreadFace }

/**
 * The gallery's cards, newest first (CH-82, CH-88). Its order is the thread's, so a card that comes down again
 * becomes the latest. Each card keeps the Coach message that came with it: the last one before it came down.
 */
export function galleryEntries(thread: ThreadEntry[]): GalleryEntry[] {
  const latest = new Map<string, GalleryEntry>()
  let said: { text: string; face?: ThreadFace } | null = null
  for (const entry of thread) {
    if (entry.kind === 'coach') said = { text: entry.text, face: entry.face }
    if (entry.kind !== 'media' && entry.kind !== 'card') continue
    latest.delete(entry.beat_id)
    latest.set(entry.beat_id, { beatId: entry.beat_id, kind: entry.kind, entryId: entry.id, coachLine: said?.text || '', face: said?.face })
  }
  return [...latest.values()].reverse()
}

export const currentBeat = (script: CoachScript, state: ThreadState | null): ScriptBeat | undefined =>
  state && !state.finished ? script.beats[state.at] : undefined

/** The card the learner answers now: the last time the current Ask beat's card came down. */
export function liveCardEntry(script: CoachScript, state: ThreadState | null): string | undefined {
  const beat = currentBeat(script, state)
  if (beat?.kind !== 'ask' || !state) return undefined
  return [...state.thread].reverse().find((entry) => entry.kind === 'card' && entry.beat_id === beat.id)?.id
}

/** Coach's face at the top: the one from its latest message (CH-74). */
export function latestFace(thread: ThreadEntry[]): ThreadFace {
  for (let index = thread.length - 1; index >= 0; index -= 1) {
    const entry = thread[index]
    if (entry.kind === 'coach' && entry.face) return entry.face
  }
  return 'idle'
}

/** What the chat bar says (CH-75): answer an own-words card here, or tell Coach a pick it can fill in. */
export function chatPlaceholder(beat: ScriptBeat | undefined): string {
  if (beat?.kind === 'ask' && beat.card.type === 'own_words') return tr('coach.activity.type_your_answer', 'Type your answer')
  if (beat?.kind === 'ask' && beat.card.coach_can_fill && ['pick_one', 'pick_some', 'scale'].includes(beat.card.type)) return tr('coach.activity.or_just_tell_me', 'Or just tell me')
  return tr('coach.preview.message_coach', 'Message Coach')
}
