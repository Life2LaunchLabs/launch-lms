'use client'

import { Camera, Sparkle } from '@phosphor-icons/react'
import type { ReactNode } from 'react'
import { Gauge } from '@components/Hub/library'
import type { AnswerType, AnswerValue, AskBeat, CoachScript, QuestionCardSpec, ResultCardSpec, ResultSection } from '@services/coach/activityScript'
import { tr } from '@/lib/tr'

/** The blanks of a fill-the-blanks card, by the names answers keep them under. */
export const blankSlots = (card: QuestionCardSpec) => card.sentence.split('___').slice(0, -1).map((_, index) => tr('coach.preview.blank_n', 'Blank {{n}}', { n: index + 1 }))

/** Each answer's id, its kind and the card it came from; a scale's comment is `<beat id>:comment`. */
export function answerKinds(script: CoachScript): Record<string, { type: AnswerType; card: QuestionCardSpec }> {
  const kinds: Record<string, { type: AnswerType; card: QuestionCardSpec }> = {}
  for (const beat of script.beats) {
    if (beat.kind !== 'ask') continue
    kinds[beat.id] = { type: beat.card.type, card: beat.card }
    if (beat.card.type === 'scale' && (beat.card.comment || '').trim()) kinds[`${beat.id}:comment`] = { type: 'comment', card: beat.card }
  }
  return kinds
}

const asText = (value: AnswerValue | undefined) => typeof value === 'string' ? value : typeof value === 'number' ? String(value) : ''
const isEmpty = (value: AnswerValue | undefined) => value === undefined || value === '' || (Array.isArray(value) && !value.length) || (typeof value === 'object' && !Array.isArray(value) && !Object.values(value).some(Boolean))

/** What a chips section shows: the picks, in the order the learner gave them. */
function chipItems(type: AnswerType, card: QuestionCardSpec, value: AnswerValue | undefined): string[] {
  if (Array.isArray(value)) return value
  if (type === 'match' && value && typeof value === 'object') return card.pairs.filter((pair) => value[pair.left]).map((pair) => `${pair.left} → ${value[pair.left]}`)
  const text = asText(value)
  return text ? [text] : []
}

/** Their words: a blanks answer is its sentence with their words in the blanks. */
function wordsOf(type: AnswerType, card: QuestionCardSpec, value: AnswerValue | undefined): string {
  if (type !== 'blanks') return asText(value)
  const picked = value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  const slots = blankSlots(card)
  return card.sentence.split('___').map((part, index, parts) => part + (index < parts.length - 1 ? picked[slots[index]] || '___' : '')).join('')
}

const quoteMark = (text: string) => `“${text.replace(/^["“]|["”]$/g, '')}”`

/** One section of a result card, in its look (CH-87). The same on the builder's card and the learner's. */
export function ResultSectionView({ section, type, card, value, quote, size = 'card' }: {
  section: ResultSection
  type: AnswerType
  card: QuestionCardSpec
  value: AnswerValue | undefined
  quote?: AnswerValue
  size?: 'card' | 'large'
}) {
  const quoteText = asText(quote)
  const quoteLine = quoteText ? <p className="text-[13px] leading-[18px] text-muted-foreground [word-break:break-word]">{quoteMark(quoteText)}</p> : null
  const steps = card.scale?.steps || 5
  const rating = typeof value === 'number' ? value : Number(asText(value)) || 0
  let body: ReactNode
  if (isEmpty(value)) {
    body = <p className="text-[15px] text-muted-foreground">{tr('coach.result.not_answered', 'Not answered')}</p>
  } else if (section.look === 'chips' && type === 'picture') {
    const src = asText(value)
    body = /^(https?:|blob:|data:|\/)/.test(src) ? <img src={src} alt={section.label || tr('coach.result.their_picture', 'Their picture')} className="max-h-48 rounded-xl border border-border object-cover" />
      : <div className="grid h-28 w-40 place-items-center rounded-xl border border-dashed border-border bg-foreground/[0.03] text-[13px] text-muted-foreground"><span className="inline-flex items-center gap-1.5"><Camera size={16} aria-hidden="true" />{src}</span></div>
  } else if (section.look === 'chips') {
    body = <ul className="flex flex-wrap gap-1.5">{chipItems(type, card, value).map((item, index) => <li key={`${item}-${index}`} className="rounded-full bg-brand-soft px-2.5 py-1 text-[15px] font-semibold leading-[22px] tracking-[-0.01em] text-brand-ink [word-break:break-word]">{item}</li>)}</ul>
  } else if (section.look === 'words') {
    body = <blockquote className="flex gap-2.5"><span aria-hidden="true" className="w-[3px] shrink-0 rounded-sm bg-brand" />
      <p className={`min-w-0 flex-1 [word-break:break-word] ${size === 'large' ? 'text-[19px] font-bold leading-[26px] tracking-[-0.02em]' : 'text-[15px] leading-[22px] tracking-[-0.01em]'}`}>{quoteMark(wordsOf(type, card, value))}</p></blockquote>
  } else if (section.look === 'gauge' || section.look === 'number') {
    const ends = rating <= steps / 2 ? card.scale?.low : card.scale?.high
    body = <div className="flex items-center gap-4">
      {section.look === 'gauge' ? <Gauge value={rating} max={steps} size={size === 'large' ? 112 : 104} />
        : <p className="shrink-0 text-[34px] font-bold leading-none tracking-[-0.03em] text-brand-ink" aria-label={tr('coach.activity.gauge', '{{value}} of {{max}}', { value: rating, max: steps })}>{rating}<span className="text-[18px] text-muted-foreground">/{steps}</span></p>}
      <div className="min-w-0 flex-1">{ends ? <p className="text-[15px] font-semibold leading-[22px]">{ends}</p> : null}{quoteLine}</div>
    </div>
  } else if (type === 'sort') {
    const items = chipItems(type, card, value)
    body = <ol className="flex flex-col gap-1.5">{items.map((item, index) => <li key={item} className="flex items-center gap-2 text-[13px] font-semibold">
      <span className="h-6 rounded-md bg-brand" style={{ width: `${Math.max(12, 100 - (index * 70) / Math.max(1, items.length - 1))}%` }} aria-hidden="true" />
      <span className="shrink-0">{index + 1}. {item}</span></li>)}</ol>
  } else {
    body = <div className="flex flex-col gap-1.5"><div className="flex gap-1" role="img" aria-label={tr('coach.activity.gauge', '{{value}} of {{max}}', { value: rating, max: steps })}>
      {Array.from({ length: steps }, (_, index) => <span key={index} className={`h-3 flex-1 rounded-full ${index < rating ? 'bg-brand' : 'bg-border'}`} />)}</div>
      <div className="flex justify-between text-[13px] text-muted-foreground"><span>{card.scale?.low}</span><span>{card.scale?.high}</span></div></div>
  }
  const quoteBelow = section.look !== 'gauge' && section.look !== 'number' ? quoteLine : null
  return <div className="flex flex-col gap-2.5" data-result-section={section.look}>
    {section.label ? <p className="text-[12px] font-extrabold uppercase leading-4 tracking-[0.08em] text-muted-foreground [word-break:break-word]">{section.label}</p> : null}
    {body}
    {quoteBelow}
  </div>
}

/**
 * The result card a learner finishes with (CH-89): the activity's sections made from their answers, in their words.
 * Coach only picked which words; the card says so.
 */
export default function ResultCard({ result, script, answers, title }: { result: ResultCardSpec; script: CoachScript; answers: Record<string, AnswerValue>; title?: string }) {
  const kinds = answerKinds(script)
  const sections = result.sections.filter((section) => kinds[section.answer])
  return <article className="flex flex-col gap-4 rounded-[20px] border border-border bg-card p-5" data-result-card>
    {(title ?? result.title) ? <p className="text-[12px] font-extrabold uppercase leading-4 tracking-[0.08em] text-brand">{title ?? result.title}</p> : null}
    {sections.map((section) => <ResultSectionView key={section.id} section={section} type={kinds[section.answer].type} card={kinds[section.answer].card}
      value={answers[section.answer]} quote={section.quote ? answers[section.quote] : undefined} size="large" />)}
    <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground"><Sparkle size={14} weight="fill" aria-hidden="true" className="shrink-0 text-foreground" />{tr('coach.result.your_words', 'Your words. Coach only picked which ones.')}</p>
  </article>
}

/** Sample answers the builder's card shows (CH-86): what a learner might say to each question. */
export function sampleAnswers(script: CoachScript): Record<string, AnswerValue> {
  const answers: Record<string, AnswerValue> = {}
  for (const beat of script.beats.filter((item): item is AskBeat => item.kind === 'ask')) {
    const card = beat.card
    const choices = card.choices.filter((choice) => choice.trim())
    switch (card.type) {
      case 'pick_one': answers[beat.id] = choices[0] || ''; break
      case 'pick_some': answers[beat.id] = choices.slice(0, Math.min(card.max_picks || 3, 3)); break
      case 'sort': answers[beat.id] = choices; break
      case 'scale': answers[beat.id] = Math.max(1, (card.scale?.steps || 5) - 1); break
      case 'match': answers[beat.id] = Object.fromEntries(card.pairs.map((pair) => [pair.left, pair.right])); break
      case 'blanks': answers[beat.id] = Object.fromEntries(blankSlots(card).map((slot, index) => [slot, card.words[index % Math.max(1, card.words.length)] || '…'])); break
      case 'picture': answers[beat.id] = tr('coach.result.sample_picture', 'Their picture'); break
      default: answers[beat.id] = tr('coach.result.sample_words', 'Their answer, in their own words, just as they wrote it.')
    }
    if (card.type === 'scale' && (card.comment || '').trim()) answers[`${beat.id}:comment`] = tr('coach.result.sample_comment', 'Kind of excited, a little nervous.')
  }
  return answers
}
