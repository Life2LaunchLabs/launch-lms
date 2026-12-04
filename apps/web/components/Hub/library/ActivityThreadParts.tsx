'use client'

import { ChatCircleText, Check, Image as ImageIcon, X } from '@phosphor-icons/react'
import { useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { tr } from '@/lib/tr'
import { CoachFace } from './CoachFace'
import { CoachLine } from './CoachLine'
import type { CoachEmote } from './coachFaces'

/** Where a question card's answer stands (D-23). */
export type QuestionCardState = 'unanswered' | 'filled' | 'updated' | 'own_words'

const pushButton = 'h-12 rounded-[14px] border-2 border-b-[5px] px-4 text-[13px] font-extrabold uppercase tracking-[0.08em] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-default disabled:opacity-50'

/**
 * A question card in the activity thread (D-23). It carries its own Done or Continue, says when the answer was
 * filled in from the learner's message (or updated by one), and has a slot for an answer in their own words.
 */
export function QuestionCard({ label, state = 'unanswered', children, quote, doneLabel, onDone, doneDisabled = false, onEdit }: {
  label: string
  state?: QuestionCardState
  /** The answer controls: chips, options, a scale. */
  children?: ReactNode
  /** An answer in their own words, shown as a quote. */
  quote?: string
  doneLabel?: string
  onDone?: () => void
  doneDisabled?: boolean
  /** Own words only: change the quote before it's kept. */
  onEdit?: () => void
}) {
  const badge = state === 'filled' ? tr('coach.activity.filled_from_message', 'Filled from your message') : state === 'updated' ? tr('coach.activity.updated_from_message', 'Updated from your message') : null
  return <section aria-label={label} data-question-card={state} className="rounded-[18px] border-2 border-brand bg-card p-4">
    <div className="flex items-start justify-between gap-2">
      <p className="pt-1 text-[12px] font-extrabold uppercase leading-4 tracking-[0.08em] text-muted-foreground">{label}</p>
      {badge ? <span role="status" className="shrink-0 rounded-full bg-brand-soft px-2.5 py-1 text-[12px] font-semibold leading-4 text-brand-ink">{badge}</span> : null}
    </div>
    {quote !== undefined ? <blockquote className="mt-3 border-l-[3px] border-brand pl-3 text-[17px] font-bold leading-[24px] tracking-[-0.02em] [word-break:break-word]">“{quote}”</blockquote> : null}
    {children ? <div className="mt-3">{children}</div> : null}
    {onDone || onEdit ? <div className="mt-4 flex gap-2.5">
      {onEdit ? <button type="button" onClick={onEdit} className={`${pushButton} flex-1 border-border bg-card text-foreground hover:bg-foreground/[0.04]`}>{tr('coach.activity.edit', 'Edit')}</button> : null}
      {onDone ? <button type="button" onClick={onDone} disabled={doneDisabled} className={`${pushButton} flex-1 border-brand border-b-[color:color-mix(in_srgb,hsl(var(--brand))_70%,black)] bg-brand text-white hover:brightness-105`}>{doneLabel || tr('coach.activity.done', 'Done')}</button> : null}
    </div> : null}
  </section>
}

/** A chip answer on a question card (D-23). Suggested is one Coach picked from the learner's message, not yet kept. */
export function QuestionChip({ label, selected = false, suggested = false, onToggle }: { label: string; selected?: boolean; suggested?: boolean; onToggle?: () => void }) {
  return <button type="button" role="checkbox" aria-checked={selected} onClick={onToggle} data-suggested={suggested || undefined}
    className={`inline-flex h-10 items-center gap-1.5 rounded-full border-[1.5px] px-3.5 text-[15px] font-semibold tracking-[-0.01em] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${selected ? 'border-brand bg-brand-soft text-brand-ink' : 'border-border bg-card text-foreground hover:border-brand/50'} ${suggested ? 'border-dashed' : ''}`}>
    {selected ? <Check size={14} weight="bold" aria-hidden="true" /> : null}{label}
  </button>
}

/** A scale answer as a gauge, for a result (D-25). */
export function Gauge({ value, max, size = 120 }: { value: number; max: number; size?: number }) {
  const fraction = Math.max(0, Math.min(1, max > 0 ? value / max : 0))
  const stroke = size * 0.18
  const radius = (size - stroke) / 2
  const length = Math.PI * radius
  const arc = `M ${stroke / 2} ${size / 2} A ${radius} ${radius} 0 0 1 ${size - stroke / 2} ${size / 2}`
  const label = tr('coach.activity.gauge', '{{value}} of {{max}}', { value, max })
  // The words sit under the arc, so they never cross it at any size.
  return <div role="img" aria-label={label} className="inline-flex flex-col items-center gap-1" data-gauge>
    <svg viewBox={`0 0 ${size} ${size / 2 + stroke / 2}`} width={size} height={size / 2 + stroke / 2} aria-hidden="true">
      <path d={arc} fill="none" stroke="hsl(var(--border))" strokeWidth={stroke} />
      <path d={arc} fill="none" stroke="hsl(var(--brand))" strokeWidth={stroke} strokeDasharray={`${fraction * length} ${length}`} />
    </svg>
    <span aria-hidden="true" className="font-bold leading-none tracking-[-0.02em] text-brand-ink" style={{ fontSize: Math.max(13, size * 0.14) }}>{label}</span>
  </div>
}

/**
 * The gallery button in Coach's header during an activity (D-26): a card, two, or a stack, showing the latest card's
 * picture or its question type, with the count once there's more than one.
 */
export function GalleryButton({ count, thumb = 'question', pictureSrc, onOpen }: { count: number; thumb?: 'picture' | 'question'; pictureSrc?: string; onOpen?: () => void }) {
  const card = 'absolute h-[42px] w-9 rounded-[5px] border-[0.75px] border-muted-foreground bg-card shadow-[0_2px_4px_rgba(0,0,0,0.12)]'
  return <button type="button" onClick={onOpen} data-gallery-button={count}
    aria-label={count === 1 ? tr('coach.activity.gallery_one', 'Your card') : tr('coach.activity.gallery_many', 'Your cards, {{count}}', { count })}
    className="relative h-[54px] w-[58px] shrink-0 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
    {count > 2 ? <span aria-hidden="true" className={`${card} left-[1px] top-[12px] rotate-12`} /> : null}
    {count > 1 ? <span aria-hidden="true" className={`${card} left-[18px] top-[1px] -rotate-[10deg]`} /> : null}
    <span aria-hidden="true" className={`${card} left-[11px] top-[6px] overflow-hidden`}>
      <span className="absolute left-[2.25px] top-[2.25px] grid size-[30px] place-items-center overflow-hidden rounded-[3px] bg-brand-soft text-foreground">
        {thumb === 'picture' && pictureSrc ? <img src={pictureSrc} alt="" className="size-full object-cover" /> : thumb === 'picture' ? <ImageIcon size={16} weight="bold" /> : <ChatCircleText size={16} weight="bold" />}
      </span>
    </span>
    {count > 1 ? <span aria-hidden="true" className="absolute left-[38px] top-0 grid size-5 place-items-center rounded-full bg-brand text-[13px] font-semibold leading-none text-white">{count > 9 ? '9+' : count}</span> : null}
  </button>
}

/** A card in the gallery: what Coach said with it, and the card itself. */
export type GalleryCard = { id: string; coachLine: string; emote?: CoachEmote; content: ReactNode; onChange?: () => void }

/**
 * The card gallery (D-31): every card so far, newest first, each with what Coach said with it. Answered questions
 * offer Change. Swipe, the dots or the arrow keys move between cards; `index` 0 is the newest.
 */
export function CardGallery({ cards, index, onIndexChange, onClose }: {
  cards: GalleryCard[]
  index: number
  onIndexChange: (next: number) => void // eslint-disable-line no-unused-vars
  onClose?: () => void
}) {
  const start = useRef<number | null>(null)
  const go = (next: number) => onIndexChange(Math.max(0, Math.min(cards.length - 1, next)))
  const card = cards[index]
  // Position counts from the oldest, so the newest card reads as "4 of 4".
  const position = cards.length - index
  const keys = (event: KeyboardEvent) => {
    if (event.key === 'ArrowLeft') { event.preventDefault(); go(index + 1) }
    if (event.key === 'ArrowRight') { event.preventDefault(); go(index - 1) }
  }
  const down = (event: PointerEvent) => { start.current = event.clientX }
  const up = (event: PointerEvent) => {
    if (start.current === null) return
    const moved = event.clientX - start.current
    start.current = null
    if (Math.abs(moved) > 40) go(moved > 0 ? index + 1 : index - 1)
  }
  if (!card) return null
  return <section aria-label={tr('coach.activity.your_cards', 'Your cards')} aria-roledescription="carousel" onKeyDown={keys} tabIndex={-1} className="flex flex-col outline-none" data-card-gallery>
    <header className="flex items-center gap-3 px-5 pb-3 pt-2">
      <h2 className="min-w-0 flex-1 text-[22px] font-extrabold tracking-[-0.02em]">{tr('coach.activity.your_cards', 'Your cards')}</h2>
      <span className="text-[15px] text-muted-foreground" aria-live="polite">{tr('coach.activity.card_position', '{{position}} of {{count}}', { position, count: cards.length })}</span>
      {onClose ? <button type="button" onClick={onClose} aria-label={tr('coach.activity.close_gallery', 'Close your cards')} className="-mr-1 rounded-full p-1 hover:bg-foreground/[0.06] focus-visible:outline-2 focus-visible:outline-brand"><X size={22} weight="bold" aria-hidden="true" /></button> : null}
    </header>
    <div className="relative mx-5 touch-pan-y select-none" onPointerDown={down} onPointerUp={up} onPointerCancel={() => { start.current = null }}>
      {index < cards.length - 1 ? <span aria-hidden="true" className="absolute inset-x-3 -bottom-4 top-4 rounded-[20px] border border-border bg-card" /> : null}
      {index < cards.length - 2 ? <span aria-hidden="true" className="absolute inset-x-6 -bottom-6 top-6 -z-10 rounded-[20px] border border-border bg-card" /> : null}
      <article aria-roledescription="slide" aria-label={tr('coach.activity.card_position', '{{position}} of {{count}}', { position, count: cards.length })} className="relative rounded-[20px] border border-border bg-card p-4 shadow-[0_6px_16px_rgba(0,0,0,0.08)]">
        <div className="flex items-start gap-2.5">
          <CoachFace emote={card.emote || 'idle'} size={30} />
          <CoachLine className="flex-1 text-[16px] leading-[22px]">{card.coachLine}</CoachLine>
        </div>
        <div className="mt-4">{card.content}</div>
        {card.onChange ? <button type="button" onClick={card.onChange} className={`${pushButton} mt-4 w-full border-border bg-card text-foreground hover:bg-foreground/[0.04]`}>{tr('coach.activity.change', 'Change')}</button> : null}
      </article>
    </div>
    <div className="mt-10 flex justify-center gap-1.5" role="group" aria-label={tr('coach.activity.choose_card', 'Choose a card')}>
      {[...cards].reverse().map((item, order) => {
        const at = cards.length - 1 - order
        return <button key={item.id} type="button" onClick={() => go(at)} aria-label={tr('coach.activity.card_position', '{{position}} of {{count}}', { position: order + 1, count: cards.length })} aria-current={at === index ? 'true' : undefined}
          className={`h-1.5 rounded-full transition-all ${at === index ? 'w-5 bg-brand' : 'w-1.5 bg-muted-foreground/40 hover:bg-muted-foreground/70'}`} />
      })}
    </div>
    <p className="mt-3 text-center text-[13px] text-muted-foreground">{tr('coach.activity.swipe_for_earlier', 'Swipe for earlier cards')}</p>
  </section>
}
