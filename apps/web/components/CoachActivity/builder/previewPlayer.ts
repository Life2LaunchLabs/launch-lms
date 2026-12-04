import type { AskBeat, CoachScript, ScriptBeat } from '@services/coach/activityScript'
import { tr } from '@/lib/tr'

/**
 * Preview's player (CH-90): plays the script as a sample learner, entirely in the browser, so nothing is saved to a
 * real learner. Lines are said exactly as written (CH-76); where Coach would answer in its own words, Preview says so.
 */
export type Answer = string | string[] | number | Record<string, string>
export type ThreadItem =
  | { id: string; kind: 'coach'; text: string }
  | { id: string; kind: 'learner'; text: string }
  | { id: string; kind: 'note'; text: string }
  | { id: string; kind: 'media'; beatId: string }
  | { id: string; kind: 'card'; beatId: string; filled?: boolean }
type NewItem = ThreadItem extends infer T ? T extends ThreadItem ? Omit<T, 'id'> : never : never
export type PlayState = { at: number; thread: ThreadItem[]; answers: Record<string, Answer>; finished: boolean; seq: number }

const item = (state: PlayState, rest: NewItem): [PlayState, ThreadItem] => {
  const made = { ...rest, id: `t${state.seq}` } as ThreadItem
  return [{ ...state, seq: state.seq + 1 }, made]
}

function push(state: PlayState, ...items: NewItem[]): PlayState {
  let next = state
  for (const rest of items) {
    const [moved, made] = item(next, rest)
    next = { ...moved, thread: [...moved.thread, made] }
  }
  return next
}

const said = (lines: string[]) => lines.filter((line) => line.trim()).map((text) => ({ kind: 'coach' as const, text }))

/** Bring in a beat: a moment shows on its own; a Teach or Ask beat drops its lines and card into the thread (CH-73). */
export function enter(script: CoachScript, state: PlayState, index: number): PlayState {
  const beat = script.beats[index]
  if (!beat) return { ...state, at: script.beats.length, finished: true }
  const at = { ...state, at: index, finished: false }
  if (beat.kind === 'moment') return at
  if (beat.kind === 'teach') return push(at, ...said(beat.lines), ...(beat.media ? [{ kind: 'media' as const, beatId: beat.id }] : []), ...said(beat.lines_after))
  return push(at, ...said(beat.lines), { kind: 'card', beatId: beat.id })
}

export const start = (script: CoachScript): PlayState => enter(script, { at: 0, thread: [], answers: {}, finished: false, seq: 0 }, 0)
export const next = (script: CoachScript, state: PlayState) => enter(script, state, state.at + 1)
export const current = (script: CoachScript, state: PlayState): ScriptBeat | undefined => script.beats[state.at]

/** Answering doesn't move on by itself; only the card's Done does. */
export const answer = (state: PlayState, beatId: string, value: Answer): PlayState => ({ ...state, answers: { ...state.answers, [beatId]: value } })

/** Done on the current Ask beat's card: Coach's lines after the card, then the next beat. */
export function done(script: CoachScript, state: PlayState): PlayState {
  const beat = current(script, state)
  if (beat?.kind !== 'ask') return next(script, state)
  return next(script, push(state, ...said(beat.lines_after)))
}

const ownWordsNote = () => tr('coach.preview.coach_own_words', 'Here Coach answers in its own words, using what you wrote for this beat.')

/** A quick reply: one that moves on brings the next beat; any other gets Coach's own answer. */
export function quickReply(script: CoachScript, state: PlayState, label: string, movesOn: boolean): PlayState {
  const said = push(state, { kind: 'learner', text: label })
  return movesOn ? next(script, said) : push(said, { kind: 'note', text: ownWordsNote() })
}

/** Picks the card's choices the learner named in the chat (CH-81 shows the same thing with Coach). */
function picksFrom(beat: AskBeat, text: string): string[] {
  const lower = text.toLowerCase()
  const named = beat.card.choices.filter((choice) => choice.trim() && lower.includes(choice.toLowerCase()))
  return beat.card.type === 'pick_one' ? named.slice(0, 1) : beat.card.max_picks ? named.slice(0, beat.card.max_picks) : named
}

/** The learner types in the chat: an own-words card fills with their words, a pick card with the choices they named. */
export function say(script: CoachScript, state: PlayState, text: string): PlayState {
  const beat = current(script, state)
  let next = push(state, { kind: 'learner', text })
  if (beat?.kind === 'ask' && (beat.card.type === 'own_words' || (beat.card.coach_can_fill && (beat.card.type === 'pick_one' || beat.card.type === 'pick_some')))) {
    const value: Answer | null = beat.card.type === 'own_words' ? text : picksFrom(beat, text)
    if (value !== null && (typeof value === 'string' || value.length)) {
      next = answer(next, beat.id, beat.card.type === 'pick_one' ? (value as string[])[0] : value)
      return push(next, { kind: 'note', text: tr('coach.preview.filled', 'Coach puts this on the card for them to confirm.') }, { kind: 'card', beatId: beat.id, filled: true })
    }
  }
  return push(next, { kind: 'note', text: ownWordsNote() })
}

/** How an answer reads in Answers so far. */
export function answerText(value: Answer | undefined): string {
  if (value === undefined || value === '' || (Array.isArray(value) && !value.length)) return '…'
  if (Array.isArray(value)) return value.join(', ')
  if (typeof value === 'object') return Object.entries(value).map(([key, val]) => `${key}: ${val}`).join(', ')
  return String(value)
}

/** The progress bar counts only the card beats (CH-74). */
export function progress(script: CoachScript, state: PlayState): number {
  const cards = script.beats.filter((beat) => beat.kind === 'ask').length
  if (!cards) return state.finished ? 1 : 0
  const passed = script.beats.slice(0, state.at).filter((beat) => beat.kind === 'ask').length
  return Math.min(1, (state.finished ? cards : passed) / cards)
}
