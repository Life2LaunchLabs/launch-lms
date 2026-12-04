import type { AskBeat, CardType, CoachScript, MomentBeat, QuestionCardSpec, ScriptAnswer, ScriptBeat, TeachBeat } from '@services/coach/activityScript'
import { tr } from '@/lib/tr'

/** The faces a moment can show (CH-72); the same four Coach uses in replies. */
export const MOMENT_FACES = ['cheer', 'idle', 'talk', 'curious'] as const

export const newBeatId = () => `beat_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`

export function blankCard(type: CardType, from?: QuestionCardSpec): QuestionCardSpec {
  const choices = from?.choices?.length ? from.choices : [tr('coach.builder.choice_one', 'First choice'), tr('coach.builder.choice_two', 'Second choice')]
  return {
    type, choices, max_picks: type === 'pick_some' ? Math.min(3, choices.length) : null,
    scale: type === 'scale' ? from?.scale || { steps: 5, low: '', high: '' } : null,
    pairs: type === 'match' ? (from?.pairs?.length ? from.pairs : [{ left: 'A', right: '1' }, { left: 'B', right: '2' }]) : [],
    sentence: type === 'blanks' ? from?.sentence || tr('coach.builder.blank_sentence', 'I feel ___ about ___.') : '',
    words: type === 'blanks' ? (from?.words?.length ? from.words : [tr('coach.builder.word_one', 'good'), tr('coach.builder.word_two', 'school')]) : [],
    length: from?.length || 'sentence', keeps: from?.keeps || 'words', ask_again: from?.ask_again ?? true,
    coach_can_fill: from?.coach_can_fill ?? true, own_options: from?.own_options ?? false, reacts: from?.reacts ?? true,
  }
}

/** A new beat of a kind (CH-71), with words to replace. */
export function newBeat(kind: ScriptBeat['kind']): ScriptBeat {
  const id = newBeatId()
  if (kind === 'moment') {
    const beat: MomentBeat = { id, kind, title: tr('coach.builder.new_moment', 'A moment'), moment: 'celebrate', style: 'coach', heading: tr('coach.builder.new_moment_heading', 'Nice going'), says: '', button: tr('coach.builder.keep_going', 'Keep going'), face: 'cheer' }
    return beat
  }
  if (kind === 'teach') {
    const beat: TeachBeat = { id, kind, title: tr('coach.builder.new_teach', 'A new idea'), lines: [''], media: null, lines_after: [], background: '', quick_replies: [{ label: tr('coach.builder.makes_sense', 'Makes sense'), moves_on: true }], moves_on_when_lands: true }
    return beat
  }
  const beat: AskBeat = { id, kind, title: tr('coach.builder.new_ask', 'A new question'), lines: [''], card: blankCard('pick_one'), lines_after: [] }
  return beat
}

export function moveBeat(beats: ScriptBeat[], from: number, to: number): ScriptBeat[] {
  if (from === to || from < 0 || to < 0 || from >= beats.length || to >= beats.length) return beats
  const next = [...beats]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved)
  return next
}

/** A copy goes right after the beat, with its own id (CH-70). */
export function copyBeat(beats: ScriptBeat[], index: number): ScriptBeat[] {
  const source = beats[index]
  if (!source) return beats
  const copy = { ...structuredClone(source), id: newBeatId(), title: tr('coach.builder.copy_title', '{{title}} (copy)', { title: source.title || '' }).trim() }
  return [...beats.slice(0, index + 1), copy, ...beats.slice(index + 1)]
}

export const removeBeat = (beats: ScriptBeat[], index: number) => beats.filter((_, at) => at !== index)

/** The first thing Coach asks in an Ask beat: what the answer is called everywhere (CH-83). */
export const questionOf = (beat: AskBeat) => beat.lines.find((line) => line.trim()) || beat.title || tr('coach.builder.question', 'Question')

export function answersOf(script: CoachScript): ScriptAnswer[] {
  return script.beats.filter((beat): beat is AskBeat => beat.kind === 'ask').map((beat) => ({ beat_id: beat.id, question: questionOf(beat), type: beat.card.type }))
}

export const cardTypeLabel = (type: CardType): string => ({
  pick_one: tr('coach.builder.type_pick_one', 'Pick one'), pick_some: tr('coach.builder.type_pick_some', 'Pick some'), sort: tr('coach.builder.type_sort', 'Sort'),
  scale: tr('coach.builder.type_scale', 'Scale'), match: tr('coach.builder.type_match', 'Match'), blanks: tr('coach.builder.type_blanks', 'Fill the blanks'),
  picture: tr('coach.builder.type_picture', 'Add a picture'), own_words: tr('coach.builder.type_own_words', 'Own words'),
})[type]

/** The label at the top of a card, as learners see it. */
export function cardHeading(card: QuestionCardSpec): string {
  switch (card.type) {
    case 'pick_one': return tr('coach.builder.heading_pick_one', 'Pick one')
    case 'pick_some': return card.max_picks ? tr('coach.builder.heading_pick_up_to', 'Pick up to {{count}}', { count: card.max_picks }) : tr('coach.builder.heading_pick_any', 'Pick any')
    case 'sort': return tr('coach.builder.heading_sort', 'Put these in order')
    case 'scale': return tr('coach.builder.heading_scale', 'Pick a spot')
    case 'match': return tr('coach.builder.heading_match', 'Match them up')
    case 'blanks': return tr('coach.builder.heading_blanks', 'Fill the blanks')
    case 'picture': return tr('coach.builder.heading_picture', 'Add a picture')
    default: return tr('coach.builder.heading_own_words', 'Answer in your own words')
  }
}

/** What a beat still needs before learners can play it; shown in the builder, never blocking a save. */
export function beatProblem(beat: ScriptBeat): string {
  if (beat.kind === 'moment') return beat.heading.trim() && beat.button.trim() ? '' : tr('coach.builder.moment_needs', 'A moment needs a title and a button.')
  if (!beat.lines.some((line) => line.trim())) return beat.kind === 'ask' ? tr('coach.builder.ask_needs_line', 'Write what Coach asks.') : tr('coach.builder.teach_needs_line', 'Write what Coach says.')
  return ''
}

/** Lines are saved exactly as written (CH-76); only empty ones are left out. */
export function forSave(script: CoachScript): CoachScript {
  const lines = (list: string[]) => list.filter((line) => line.trim())
  return {
    ...script,
    beats: script.beats.map((beat) => beat.kind === 'moment' ? beat : beat.kind === 'teach'
      ? { ...beat, lines: lines(beat.lines), lines_after: lines(beat.lines_after), quick_replies: beat.quick_replies.filter((reply) => reply.label.trim()) }
      : { ...beat, lines: lines(beat.lines), lines_after: lines(beat.lines_after), card: cardForSave(beat.card) }),
  }
}

function cardForSave(card: QuestionCardSpec): QuestionCardSpec {
  const choices = card.choices.filter((choice) => choice.trim())
  const maxPicks = card.max_picks ? Math.min(card.max_picks, Math.max(1, choices.length)) : null
  return { ...card, choices, max_picks: maxPicks, words: card.words.filter((word) => word.trim()), pairs: card.pairs.filter((pair) => pair.left.trim() && pair.right.trim()) }
}
