'use client'

import { useState } from 'react'
import { CoachFollowUpChip, QuestionChip } from '@components/Hub/library'
import type { QuestionCardSpec } from '@services/coach/activityScript'
import { tr } from '@/lib/tr'

type Picked = Record<string, string>

const tile = 'relative flex min-h-14 items-center rounded-2xl border-[1.5px] px-3.5 py-2 text-left text-[15px] font-semibold leading-5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-default'

/**
 * Match pairs: tap one on each side (CH-18). A pair shows the same number on both tiles; tapping a paired tile
 * unpairs it, and Start over clears every pair.
 */
export function MatchBody({ card, picked, live, onAnswer }: { card: QuestionCardSpec; picked: Picked; live: boolean; onAnswer: (value: Picked) => void }) { // eslint-disable-line no-unused-vars
  const [left, setLeft] = useState<string | null>(null)
  const lefts = card.pairs.map((pair) => pair.left)
  const rights = card.pairs.map((pair) => pair.right)
  const order = lefts.filter((item) => picked[item])
  const numberOf = (item: string, side: 'left' | 'right') => {
    const index = side === 'left' ? order.indexOf(item) : order.findIndex((key) => picked[key] === item)
    return index < 0 ? null : index + 1
  }
  const unpair = (key: string) => { const next = { ...picked }; delete next[key]; onAnswer(next) }
  const tapLeft = (item: string) => { if (picked[item]) unpair(item); else setLeft(left === item ? null : item) }
  const tapRight = (item: string) => {
    const owner = order.find((key) => picked[key] === item)
    if (owner) return unpair(owner)
    if (left) { onAnswer({ ...picked, [left]: item }); setLeft(null) }
  }
  const side = (items: string[], which: 'left' | 'right') => <div className="flex flex-col gap-2">
    {items.map((item) => {
      const number = numberOf(item, which)
      const active = which === 'left' && left === item
      return <button key={item} type="button" disabled={!live} aria-pressed={active || number !== null} onClick={() => (which === 'left' ? tapLeft(item) : tapRight(item))}
        className={`${tile} ${active ? 'border-brand bg-brand-soft text-brand-ink' : number !== null ? 'border-border bg-muted/60 text-muted-foreground' : 'border-border bg-card hover:border-brand/50'}`}>
        {item}
        {number !== null ? <span className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-brand text-[11px] font-bold text-white" aria-label={tr('coach.activity.pair_n', 'Pair {{n}}', { n: number })}>{number}</span> : null}
      </button>
    })}
  </div>
  return <div className="flex flex-col gap-3">
    <div className="grid grid-cols-2 gap-2.5">{side(lefts, 'left')}{side(rights, 'right')}</div>
    {live && order.length ? <div><CoachFollowUpChip label={tr('coach.activity.start_over', 'Start over')} onClick={() => { setLeft(null); onAnswer({}) }} /></div> : null}
  </div>
}

/**
 * Fill the blanks: tap a word into the next gap, or type one (CH-18). Tapping a filled gap empties it.
 */
export function BlanksBody({ card, slots, picked, live, onAnswer }: { card: QuestionCardSpec; slots: string[]; picked: Picked; live: boolean; onAnswer: (value: Picked) => void }) { // eslint-disable-line no-unused-vars
  const [typed, setTyped] = useState('')
  const used = new Set(Object.values(picked))
  const put = (word: string) => {
    const gap = slots.find((slot) => !picked[slot])
    if (gap && word.trim()) onAnswer({ ...picked, [gap]: word.trim() })
  }
  const clear = (slot: string) => { const next = { ...picked }; delete next[slot]; onAnswer(next) }
  const parts = card.sentence.split('___')
  const full = slots.every((slot) => picked[slot])
  return <div className="flex flex-col gap-3">
    <p className="flex flex-wrap items-center gap-x-1.5 gap-y-2 text-[17px] font-semibold leading-7">
      {parts.map((part, index) => {
        // Punctuation right after a gap stays with it, so a lone "." never wraps onto its own line.
        const stuck = index > 0 ? (part.match(/^[.,!?;:]+/)?.[0] ?? '') : ''
        const words = part.slice(stuck.length).trim()
        const after = parts[index + 1]?.match(/^[.,!?;:]+/)?.[0] ?? ''
        return <span key={index} className="contents">
          {words ? <span>{words}</span> : null}
          {index < parts.length - 1 ? <span className="inline-flex items-center whitespace-nowrap">{picked[slots[index]]
            ? <button type="button" disabled={!live} onClick={() => clear(slots[index])} aria-label={tr('coach.activity.clear_blank', 'Clear {{word}}', { word: picked[slots[index]] })}
              className="rounded-lg bg-brand-soft px-2.5 py-1 text-brand-ink">{picked[slots[index]]}</button>
            : <span className="inline-block h-9 w-24 rounded-lg border-[1.5px] border-dashed border-brand/60" aria-label={slots[index]} />}{after}</span> : null}
        </span>
      })}
    </p>
    <div className="flex flex-wrap gap-2">{card.words.map((word) => <QuestionChip key={word} label={word} selected={used.has(word)} onToggle={live && !used.has(word) ? () => put(word) : undefined} />)}</div>
    {live && !full ? <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); put(typed); setTyped('') }}>
      <input value={typed} maxLength={40} onChange={(event) => setTyped(event.target.value)} placeholder={tr('coach.activity.type_a_word', 'Or type your own')}
        aria-label={tr('coach.activity.type_a_word', 'Or type your own')} className="h-10 min-w-0 flex-1 rounded-xl border-[1.5px] border-border bg-card px-3 text-[15px] outline-none focus:border-brand" />
      <button type="submit" disabled={!typed.trim()} className="h-10 rounded-xl border-[1.5px] border-border px-3.5 text-[15px] font-semibold disabled:opacity-40">{tr('coach.activity.put_in', 'Put it in')}</button>
    </form> : null}
  </div>
}
