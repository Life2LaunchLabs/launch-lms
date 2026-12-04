'use client'

import { ChatCircleText, Check, DotsSixVertical, GraduationCap, Sparkle } from '@phosphor-icons/react'
import type { DragEvent, ReactNode } from 'react'
import { tr } from '@/lib/tr'
import { CoachFace } from './CoachFace'

/** The kinds of beat in a coach activity script, each with its icon (D-20). */
export type BeatKind = 'moment' | 'teach' | 'ask'

const BEAT_ICONS: Record<BeatKind, ReactNode> = {
  moment: <Sparkle size={18} weight="fill" />,
  teach: <GraduationCap size={18} weight="bold" />,
  ask: <ChatCircleText size={18} weight="bold" />,
}

/** A beat in the builder's script list (D-20): the kind's icon and the title only; selected opens it in the editor. */
export function BeatRow({ kind, title, selected = false, onSelect }: { kind: BeatKind; title: string; selected?: boolean; onSelect?: () => void }) {
  return <button type="button" onClick={onSelect} aria-current={selected ? 'true' : undefined} data-beat-row={kind}
    className={`flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${selected ? 'bg-brand-soft text-brand-ink' : 'text-foreground hover:bg-foreground/[0.05]'}`}>
    <span aria-hidden="true" className={`grid size-[30px] shrink-0 place-items-center rounded-lg ${selected ? 'bg-background text-brand' : 'bg-foreground/[0.06] text-foreground'}`}>{BEAT_ICONS[kind]}</span>
    <span className="min-w-0 flex-1 text-[15px] font-medium leading-[22px] tracking-[-0.01em] [word-break:break-word]">{title}</span>
  </button>
}

/**
 * A question's answer in the result editor's list (D-21): the question, its answer type, and a mark when it is on the
 * card. Drag it onto the card to add a section; one not on the card yet waits, lighter, with a border.
 */
export function AnswerRow({ question, answerType, onCard = false, onDragStart }: {
  question: string
  answerType: string
  onCard?: boolean
  onDragStart?: (event: DragEvent<HTMLDivElement>) => void // eslint-disable-line no-unused-vars
}) {
  return <div draggable={Boolean(onDragStart)} onDragStart={onDragStart} data-answer-row data-on-card={onCard || undefined}
    className={`flex items-start gap-2 rounded-xl px-2 py-2.5 ${onCard ? '' : 'border border-border'} ${onDragStart ? 'cursor-grab active:cursor-grabbing' : ''}`}>
    <DotsSixVertical size={14} weight="bold" className="mt-1 shrink-0 text-muted-foreground/70" aria-hidden="true" />
    <span className={`min-w-0 flex-1 ${onCard ? '' : 'opacity-55'}`}>
      <span className="block text-[15px] font-medium leading-[22px] tracking-[-0.01em] [word-break:break-word]">{question}</span>
      <span className="block text-[13px] leading-[18px] text-muted-foreground">{answerType}</span>
    </span>
    {onCard ? <Check size={16} weight="bold" className="mt-1 shrink-0 text-foreground" aria-label={tr('coach.activity.on_the_card', 'On the card')} /> : null}
  </div>
}

/** Who decides one part of a coach activity (D-22). */
export type Decider = 'you' | 'coach' | 'either' | 'learner'

/** A row of the Coach tab: what is decided, a line on how, and who decides it (D-22). */
export function WhoDecidesRow({ title, detail, decider }: { title: string; detail?: string; decider: Decider }) {
  const label = { you: tr('coach.activity.decider_you', 'You'), coach: tr('coach.activity.decider_coach', 'Coach'), either: tr('coach.activity.decider_either', 'You or Coach'), learner: tr('coach.activity.decider_learner', 'Learner') }[decider]
  return <div className="flex items-center gap-3 px-4 py-3" data-who-decides={decider}>
    <div className="min-w-0 flex-1">
      <p className="text-[15px] font-semibold leading-[22px] tracking-[-0.01em]">{title}</p>
      {detail ? <p className="text-[13px] leading-[18px] text-muted-foreground">{detail}</p> : null}
    </div>
    <span className={`shrink-0 rounded-full px-2.5 py-1 text-[13px] font-semibold leading-[18px] ${decider === 'you' ? 'bg-brand-soft text-brand-ink' : 'border border-border bg-card text-foreground'}`}>{label}</span>
  </div>
}

/** The looks a result section can take (D-24). */
export type ResultLook = 'chips' | 'words' | 'gauge' | 'number' | 'bars'

const LOOK_LABELS = (): Record<ResultLook, string> => ({
  chips: tr('coach.activity.look_chips', 'Chips'),
  words: tr('coach.activity.look_words', 'Their words'),
  gauge: tr('coach.activity.look_gauge', 'Gauge'),
  number: tr('coach.activity.look_number', 'Number'),
  bars: tr('coach.activity.look_bars', 'Bars'),
})

/**
 * The look picker for a result section (D-24). Only the looks that fit the answer are offered; the rest are named
 * under it so the builder knows why they're missing.
 */
export function ResultLookPicker({ fits, value, onChange, label }: {
  fits: ResultLook[]
  value: ResultLook
  onChange: (look: ResultLook) => void // eslint-disable-line no-unused-vars
  label?: string
}) {
  const names = LOOK_LABELS()
  const off = (Object.keys(names) as ResultLook[]).filter((look) => !fits.includes(look))
  return <div data-look-picker>
    <div role="radiogroup" aria-label={label || tr('coach.activity.look', 'Look')} className="flex rounded-xl border border-border bg-foreground/[0.04] p-[3px]">
      {fits.map((look) => <button key={look} type="button" role="radio" aria-checked={value === look} onClick={() => onChange(look)}
        className={`h-8 flex-1 rounded-[9px] px-2 text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand ${value === look ? 'border border-brand bg-background text-brand-ink' : 'text-muted-foreground hover:text-foreground'}`}>{names[look]}</button>)}
    </div>
    {off.length ? <p className="mt-2 text-[13px] leading-[18px] text-muted-foreground">{tr('coach.activity.looks_off', 'Not offered for this answer: {{looks}}.', { looks: off.map((look) => names[look]).join(', ') })}</p> : null}
  </div>
}

/** How a moment looks to the learner (D-32). */
export type MomentStyle = 'plain' | 'coach'

/** A style tile for a moment (D-32): Plain, or Coach color. */
export function MomentStyleTile({ style, selected = false, onSelect }: { style: MomentStyle; selected?: boolean; onSelect?: () => void }) {
  return <button type="button" role="radio" aria-checked={selected} onClick={onSelect} data-moment-style={style}
    className={`flex w-full flex-col items-center gap-2 rounded-2xl border-2 p-1.5 pb-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${selected ? 'border-brand bg-brand-soft text-brand-ink' : 'border-border bg-card text-foreground hover:border-brand/50'}`}>
    <span aria-hidden="true" className={`grid h-14 w-full place-items-center rounded-xl ${style === 'coach' ? 'bg-brand/25' : 'border border-border bg-foreground/[0.04]'}`}>
      <CoachFace emote="cheer" size={34} />
    </span>
    <span className="text-[13px] font-semibold leading-[18px]">{style === 'coach' ? tr('coach.activity.style_coach', 'Coach color') : tr('coach.activity.style_plain', 'Plain')}</span>
  </button>
}
