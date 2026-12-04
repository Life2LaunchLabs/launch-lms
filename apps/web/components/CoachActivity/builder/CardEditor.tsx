'use client'

import { Camera, Plus, X } from '@phosphor-icons/react'
import { QuestionCard } from '@components/Hub/library'
import type { QuestionCardSpec } from '@services/coach/activityScript'
import { tr } from '@/lib/tr'
import { cardHeading } from './script'

const chipInput = 'h-10 min-w-[4.5rem] rounded-full border-[1.5px] border-border bg-card px-3.5 text-[15px] font-semibold tracking-[-0.01em] text-foreground outline-none focus:border-brand'
const addLink = 'inline-flex h-10 items-center gap-1 rounded-full px-2 text-[15px] font-semibold text-brand hover:underline focus-visible:outline-2 focus-visible:outline-brand'
const removeButton = 'grid size-6 place-items-center rounded-full text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand'

/** Grows an input to its text so a choice reads like the chip learners tap. */
const width = (text: string, min = 6) => ({ width: `${Math.max(min, text.length + 3)}ch` })

function ChoiceList({ values, onChange, addLabel, max = 12 }: { values: string[]; onChange: (next: string[]) => void; addLabel: string; max?: number }) { // eslint-disable-line no-unused-vars
  return <div className="flex flex-wrap items-center gap-2">
    {values.map((value, index) => <span key={index} className="inline-flex items-center gap-0.5">
      <input value={value} maxLength={80} onChange={(event) => onChange(values.map((item, at) => at === index ? event.target.value : item))}
        aria-label={tr('coach.builder.choice_n', 'Choice {{n}}', { n: index + 1 })} className={chipInput} style={width(value)} />
      {values.length > 2 ? <button type="button" onClick={() => onChange(values.filter((_, at) => at !== index))} aria-label={tr('coach.builder.remove_choice', 'Remove {{choice}}', { choice: value || index + 1 })} className={removeButton}><X size={12} weight="bold" aria-hidden="true" /></button> : null}
    </span>)}
    {values.length < max ? <button type="button" onClick={() => onChange([...values, ''])} className={addLink}><Plus size={14} weight="bold" aria-hidden="true" />{addLabel}</button> : null}
  </div>
}

/**
 * The question card in the middle of the builder, exactly as learners see it (CH-78): its choices are edited in place,
 * and its type, count and other settings are in the sidebar. Done is shown as learners see it and does nothing here.
 */
export default function CardEditor({ card, onChange }: { card: QuestionCardSpec; onChange: (next: QuestionCardSpec) => void }) { // eslint-disable-line no-unused-vars
  const set = (patch: Partial<QuestionCardSpec>) => onChange({ ...card, ...patch })
  let body: React.ReactNode = null
  if (card.type === 'pick_one' || card.type === 'pick_some') {
    body = <ChoiceList values={card.choices} onChange={(choices) => set({ choices })} addLabel={tr('coach.builder.add_choice', 'Add choice')} />
  } else if (card.type === 'sort') {
    body = <ol className="flex flex-col gap-2">
      {card.choices.map((value, index) => <li key={index} className="flex items-center gap-2">
        <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-soft text-[13px] font-bold text-brand-ink">{index + 1}</span>
        <input value={value} maxLength={80} onChange={(event) => set({ choices: card.choices.map((item, at) => at === index ? event.target.value : item) })}
          aria-label={tr('coach.builder.item_n', 'Item {{n}}', { n: index + 1 })} className={`${chipInput} min-w-0 flex-1 rounded-xl`} />
        {card.choices.length > 2 ? <button type="button" onClick={() => set({ choices: card.choices.filter((_, at) => at !== index) })} aria-label={tr('coach.builder.remove_item', 'Remove item {{n}}', { n: index + 1 })} className={removeButton}><X size={12} weight="bold" aria-hidden="true" /></button> : null}
      </li>)}
      {card.choices.length < 12 ? <li><button type="button" onClick={() => set({ choices: [...card.choices, ''] })} className={addLink}><Plus size={14} weight="bold" aria-hidden="true" />{tr('coach.builder.add_item', 'Add item')}</button></li> : null}
    </ol>
  } else if (card.type === 'scale') {
    const scale = card.scale || { steps: 5, low: '', high: '' }
    body = <div>
      <div className="flex gap-1.5" aria-hidden="true">{Array.from({ length: scale.steps }, (_, index) => <span key={index} className="grid h-11 flex-1 place-items-center rounded-xl border-[1.5px] border-border text-[15px] font-semibold">{index + 1}</span>)}</div>
      <div className="mt-2 flex justify-between gap-3 text-[13px] text-muted-foreground"><span>{scale.low || tr('coach.builder.scale_low_hint', 'Low end')}</span><span className="text-right">{scale.high || tr('coach.builder.scale_high_hint', 'High end')}</span></div>
    </div>
  } else if (card.type === 'match') {
    body = <div className="flex flex-col gap-2">
      {card.pairs.map((pair, index) => <div key={index} className="flex items-center gap-2">
        {(['left', 'right'] as const).map((side) => <input key={side} value={pair[side]} maxLength={80}
          onChange={(event) => set({ pairs: card.pairs.map((item, at) => at === index ? { ...item, [side]: event.target.value } : item) })}
          aria-label={side === 'left' ? tr('coach.builder.pair_left', 'Pair {{n}}, left', { n: index + 1 }) : tr('coach.builder.pair_right', 'Pair {{n}}, right', { n: index + 1 })}
          className={`${chipInput} min-w-0 flex-1 rounded-xl`} />)}
        {card.pairs.length > 2 ? <button type="button" onClick={() => set({ pairs: card.pairs.filter((_, at) => at !== index) })} aria-label={tr('coach.builder.remove_pair', 'Remove pair {{n}}', { n: index + 1 })} className={removeButton}><X size={12} weight="bold" aria-hidden="true" /></button> : null}
      </div>)}
      {card.pairs.length < 8 ? <button type="button" onClick={() => set({ pairs: [...card.pairs, { left: '', right: '' }] })} className={`${addLink} self-start`}><Plus size={14} weight="bold" aria-hidden="true" />{tr('coach.builder.add_pair', 'Add pair')}</button> : null}
    </div>
  } else if (card.type === 'blanks') {
    body = <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-[13px] text-muted-foreground">{tr('coach.builder.blank_sentence_label', 'The sentence, with ___ for each blank')}
        <input value={card.sentence} maxLength={600} onChange={(event) => set({ sentence: event.target.value })} className={`${chipInput} rounded-xl text-[17px]`} /></label>
      <ChoiceList values={card.words} onChange={(words) => set({ words })} addLabel={tr('coach.builder.add_word', 'Add word')} />
    </div>
  } else if (card.type === 'picture') {
    body = <div className="grid h-28 place-items-center rounded-xl border-[1.5px] border-dashed border-border text-[15px] text-muted-foreground"><span className="inline-flex items-center gap-2"><Camera size={18} aria-hidden="true" />{tr('coach.builder.picture_slot', 'They add a picture here.')}</span></div>
  } else {
    body = <div className="grid min-h-14 place-items-center rounded-xl border-[1.5px] border-dashed border-border bg-foreground/[0.03] px-4 py-3 text-center text-[15px] text-muted-foreground">{tr('coach.builder.own_words_slot', 'Type below. Your answer shows up here.')}</div>
  }
  return <QuestionCard label={cardHeading(card)} onDone={() => {}} doneDisabled={false}>{body}</QuestionCard>
}
