'use client'

import { ArrowDown, ArrowUp, Camera } from '@phosphor-icons/react'
import { useState } from 'react'
import { QuestionCard, QuestionChip } from '@components/Hub/library'
import type { AskBeat } from '@services/coach/activityScript'
import { tr } from '@/lib/tr'
import type { Answer } from './previewPlayer'
import { blankSlots } from '../result/ResultCard'
import { cardHeading } from './script'

const select = 'h-10 min-w-0 flex-1 rounded-xl border-[1.5px] border-border bg-card px-2 text-[15px] font-semibold outline-none focus:border-brand'

/**
 * A question card as the learner answers it, in Preview and in the live thread. Done only on the live card moves on
 * (CH-79). A card filled from the chat says so (CH-81), and an own-words answer can be edited before Done (CH-80).
 */
export default function PreviewCard({ beat, value, comment, live, filled, mark, onAnswer, onComment, onDone, onPicture, doneLabel }: {
  beat: AskBeat
  value: Answer | undefined
  comment?: string
  onComment?: (text: string) => void // eslint-disable-line no-unused-vars
  live: boolean
  filled?: boolean
  mark?: 'filled' | 'updated'
  onAnswer: (value: Answer) => void // eslint-disable-line no-unused-vars
  onDone: () => void
  /** The live thread keeps a picture: upload it and give back where it's kept. Preview shows it in the browser only. */
  onPicture?: (file: File) => Promise<string> // eslint-disable-line no-unused-vars
  doneLabel?: string
}) {
  const card = beat.card
  const [editing, setEditing] = useState<string | null>(null)
  const choices = card.choices.filter((choice) => choice.trim())
  let body: React.ReactNode = null
  let answered = value !== undefined && value !== '' && !(Array.isArray(value) && !value.length)
  if (card.type === 'pick_one' || card.type === 'pick_some') {
    const picked = Array.isArray(value) ? value : typeof value === 'string' ? [value] : []
    const toggle = (choice: string) => {
      if (card.type === 'pick_one') return onAnswer(choice)
      const next = picked.includes(choice) ? picked.filter((item) => item !== choice) : [...picked, choice]
      if (!card.max_picks || next.length <= card.max_picks) onAnswer(next)
    }
    // An option the learner named in the chat (own options on) sits after the builder's choices (CH-81).
    const shown = [...choices, ...picked.filter((item) => !choices.includes(item))]
    body = <div className="flex flex-wrap gap-2">{shown.map((choice) => <QuestionChip key={choice} label={choice} selected={picked.includes(choice)} onToggle={live ? () => toggle(choice) : undefined} />)}</div>
  } else if (card.type === 'sort') {
    const order = Array.isArray(value) && value.length === choices.length ? value : choices
    const move = (from: number, to: number) => { const next = [...order]; const [item] = next.splice(from, 1); next.splice(to, 0, item); onAnswer(next) }
    answered = true
    body = <ol className="flex flex-col gap-1.5">{order.map((choice, index) => <li key={choice} className="flex items-center gap-2 rounded-xl border-[1.5px] border-border px-3 py-2 text-[15px] font-semibold">
      <span className="min-w-0 flex-1">{index + 1}. {choice}</span>
      <button type="button" disabled={!live || index === 0} onClick={() => move(index, index - 1)} aria-label={tr('coach.preview.move_up', 'Move {{item}} up', { item: choice })} className="rounded p-1 disabled:opacity-30"><ArrowUp size={14} aria-hidden="true" /></button>
      <button type="button" disabled={!live || index === order.length - 1} onClick={() => move(index, index + 1)} aria-label={tr('coach.preview.move_down', 'Move {{item}} down', { item: choice })} className="rounded p-1 disabled:opacity-30"><ArrowDown size={14} aria-hidden="true" /></button>
    </li>)}</ol>
  } else if (card.type === 'scale') {
    const scale = card.scale || { steps: 5, low: '', high: '' }
    body = <div><div className="flex gap-1.5" role="radiogroup" aria-label={cardHeading(card)}>{Array.from({ length: scale.steps }, (_, index) => <button key={index} type="button" role="radio" aria-checked={value === index + 1} disabled={!live}
      onClick={() => onAnswer(index + 1)} className={`h-11 flex-1 rounded-xl border-[1.5px] text-[15px] font-semibold ${value === index + 1 ? 'border-brand bg-brand-soft text-brand-ink' : 'border-border'}`}>{index + 1}</button>)}</div>
      <div className="mt-2 flex justify-between text-[13px] text-muted-foreground"><span>{scale.low}</span><span>{scale.high}</span></div>
      {card.comment?.trim() ? <label className="mt-3 flex flex-col gap-1 text-[13px] font-semibold">{card.comment}
        <input value={comment || ''} disabled={!live} maxLength={300} onChange={(event) => onComment?.(event.target.value)} className="h-10 rounded-xl border-[1.5px] border-border bg-card px-3 text-[15px] font-normal outline-none focus:border-brand" /></label> : null}</div>
  } else if (card.type === 'match' || card.type === 'blanks') {
    const slots = card.type === 'match' ? card.pairs.map((pair) => pair.left) : blankSlots(card)
    const options = card.type === 'match' ? card.pairs.map((pair) => pair.right) : card.words
    const picked = (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as Record<string, string>
    answered = slots.every((slot) => picked[slot])
    body = <div className="flex flex-col gap-2">
      {card.type === 'blanks' ? <p className="text-[17px] font-semibold">{card.sentence.split('___').map((part, index, parts) => <span key={index}>{part}{index < parts.length - 1 ? <b className="text-brand">{picked[slots[index]] || '___'}</b> : null}</span>)}</p> : null}
      {slots.map((slot) => <label key={slot} className="flex items-center gap-2 text-[15px] font-semibold"><span className="w-24 shrink-0 truncate">{slot}</span>
        <select disabled={!live} value={picked[slot] || ''} onChange={(event) => onAnswer({ ...picked, [slot]: event.target.value })} className={select}>
          <option value="">{tr('coach.preview.choose', 'Choose')}</option>{options.map((option) => <option key={option} value={option}>{option}</option>)}
        </select></label>)}
    </div>
  } else if (card.type === 'picture') {
    body = <label className="grid h-28 cursor-pointer place-items-center rounded-xl border-[1.5px] border-dashed border-border text-[15px] text-muted-foreground">
      {typeof value === 'string' && value ? <img src={value} alt="" className="h-full rounded-lg object-cover" /> : <span className="inline-flex items-center gap-2"><Camera size={18} aria-hidden="true" />{tr('coach.preview.add_picture', 'Add a picture')}</span>}
      <input type="file" accept="image/*" className="sr-only" disabled={!live} onChange={(event) => { const file = event.target.files?.[0]; if (file) void (onPicture ? onPicture(file) : Promise.resolve(URL.createObjectURL(file))).then(onAnswer).catch(() => undefined) }} />
    </label>
  }
  const quote = card.type === 'own_words' && editing === null ? (typeof value === 'string' && value ? value : undefined) : undefined
  if (card.type === 'own_words' && editing !== null) {
    body = <textarea value={editing} autoFocus maxLength={1000} rows={3} onChange={(event) => setEditing(event.target.value)} aria-label={tr('coach.activity.edit_answer', 'Edit your answer')}
      className="w-full rounded-xl border-[1.5px] border-border bg-card px-3 py-2 text-[17px] font-semibold leading-6 outline-none focus:border-brand" />
  }
  const ownWordsSlot = card.type === 'own_words' && !quote
    ? <div className="grid min-h-14 place-items-center rounded-xl border-[1.5px] border-dashed border-border px-4 py-3 text-center text-[15px] text-muted-foreground">{tr('coach.builder.own_words_slot', 'Type below. Your answer shows up here.')}</div> : null
  const count = Array.isArray(value) && card.type === 'pick_some' && value.length ? tr('coach.preview.done_picked', 'Done · {{count}} picked', { count: value.length }) : undefined
  const keepEdit = () => { if (editing?.trim()) onAnswer(editing.trim()); setEditing(null) }
  return <QuestionCard label={cardHeading(card)} state={mark || (filled ? 'filled' : 'unanswered')} quote={quote} doneLabel={editing !== null ? tr('coach.activity.keep', 'Keep') : count || doneLabel}
    onEdit={live && quote && editing === null ? () => setEditing(quote) : undefined}
    onDone={live ? (editing !== null ? keepEdit : onDone) : undefined} doneDisabled={editing !== null ? !editing.trim() : !answered && card.type !== 'sort'}>{body || ownWordsSlot}</QuestionCard>
}
