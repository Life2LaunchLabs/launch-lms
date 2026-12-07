import type { AnswerType, AskBeat, CardType, CoachScript, MomentBeat, QuestionCardSpec, ResultCardSpec, ResultLook, ResultSection, ScriptAnswer, ScriptBeat, TeachBeat } from '@services/coach/activityScript'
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
    comment: type === 'scale' ? from?.comment || '' : '',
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

const isEnd = (beat: ScriptBeat | undefined) => beat?.kind === 'moment' && beat.moment === 'end'

/** Where a new beat goes: right after the selected beat, and never after an End moment (DEV-327). */
export function insertAt(beats: ScriptBeat[], selected: number): number {
  let at = beats.length ? Math.min(Math.max(selected, 0), beats.length - 1) + 1 : 0
  while (at > 0 && isEnd(beats[at - 1])) at -= 1
  return at
}

/** Puts a new beat where insertAt says; returns the beats and the new beat's index. */
export function insertBeat(beats: ScriptBeat[], selected: number, beat: ScriptBeat): [ScriptBeat[], number] {
  const at = insertAt(beats, selected)
  return [[...beats.slice(0, at), beat, ...beats.slice(at)], at]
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

/** Every answer the script asks for (CH-83); a scale that asks why has its comment as an answer of its own (CH-87). */
export function answersOf(script: CoachScript): ScriptAnswer[] {
  return script.beats.filter((beat): beat is AskBeat => beat.kind === 'ask').flatMap((beat) => {
    const row: ScriptAnswer = { beat_id: beat.id, question: questionOf(beat), type: beat.card.type }
    const comment = beat.card.type === 'scale' ? (beat.card.comment || '').trim() : ''
    return comment ? [row, { beat_id: `${beat.id}:comment`, question: comment, type: 'comment' as const }] : [row]
  })
}

export const cardTypeLabel = (type: AnswerType): string => type === 'comment' ? tr('coach.builder.type_comment', 'Comment') : ({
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
  const beats: ScriptBeat[] = script.beats.map((beat) => beat.kind === 'moment' ? beat : beat.kind === 'teach'
      ? { ...beat, lines: lines(beat.lines), lines_after: lines(beat.lines_after), quick_replies: beat.quick_replies.filter((reply) => reply.label.trim()) }
      : { ...beat, lines: lines(beat.lines), lines_after: lines(beat.lines_after), card: cardForSave(beat.card) })
  const saved = { ...script, beats }
  return { ...saved, result: resultForSave(saved) }
}

function cardForSave(card: QuestionCardSpec): QuestionCardSpec {
  const choices = card.choices.filter((choice) => choice.trim())
  const maxPicks = card.max_picks ? Math.min(card.max_picks, Math.max(1, choices.length)) : null
  return { ...card, choices, max_picks: maxPicks, words: card.words.filter((word) => word.trim()), pairs: card.pairs.filter((pair) => pair.left.trim() && pair.right.trim()) }
}

/** The looks that fit each kind of answer, the first being the one a new section starts in (CH-86, CH-87). */
export const LOOKS: Record<AnswerType, ResultLook[]> = {
  pick_one: ['chips'], pick_some: ['chips'], sort: ['chips', 'bars'], picture: ['chips'], match: ['chips'],
  scale: ['gauge', 'number', 'bars'], blanks: ['words'], own_words: ['words'], comment: ['words'],
}
/** Answers a section can quote: the learner's own words (CH-87). */
export const QUOTABLE: AnswerType[] = ['own_words', 'comment']

export const newSectionId = () => `section_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`

/** A section for an answer dropped on the card (CH-86): named by its question, in the look that fits it. */
export function newSection(answer: ScriptAnswer): ResultSection {
  return { id: newSectionId(), label: answer.question.slice(0, 60), answer: answer.beat_id, look: LOOKS[answer.type][0], quote: null }
}

/** A section shows another answer (CH-87): the look carries over when it fits, the quote when it's still another answer. */
export function withAnswer(section: ResultSection, answer: ScriptAnswer): ResultSection {
  const looks = LOOKS[answer.type]
  return { ...section, answer: answer.beat_id, look: looks.includes(section.look) ? section.look : looks[0], quote: section.quote === answer.beat_id ? null : section.quote }
}

export function moveSection(sections: ResultSection[], from: number, to: number): ResultSection[] {
  if (from === to || from < 0 || to < 0 || from >= sections.length || to > sections.length) return sections
  const next = [...sections]
  const [moved] = next.splice(from, 1)
  next.splice(to > from ? to - 1 : to, 0, moved)
  return next
}

/** Sections of questions taken out go with them; looks that stopped fitting go back to the first that fits. */
export function resultForSave(script: CoachScript): ResultCardSpec {
  const types = Object.fromEntries(answersOf(script).map((row) => [row.beat_id, row.type])) as Record<string, AnswerType>
  const result = script.result || { title: '', sections: [] }
  return {
    title: result.title || '',
    sections: (result.sections || []).filter((section) => types[section.answer]).map((section) => {
      const looks = LOOKS[types[section.answer]]
      const quote = section.quote && section.quote !== section.answer && QUOTABLE.includes(types[section.quote]) ? section.quote : null
      return { ...section, look: looks.includes(section.look) ? section.look : looks[0], quote }
    }),
  }
}
