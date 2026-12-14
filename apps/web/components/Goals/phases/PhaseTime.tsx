'use client'
/* eslint-disable no-unused-vars -- parameter names in function types */

import React from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import type { LifeDoc, Phase } from '@services/life/life'
import { MonthPicker } from './PhasePickers'
import { below, byId, lastMonthOf, lenOf, mi, monthText, parents, wayOf, ym } from './graph'

import { tr } from '@/lib/tr'

/** "6 mo", "1 yr", "2 yrs 3 mo". */
export function lengthText(months: number): string {
  const y = Math.floor(months / 12), m = months % 12
  const ys = y ? (y === 1 ? tr('goals.phase_time.one_year', '1 yr') : tr('goals.phase_time.years', '{{n}} yrs', { n: y })) : ''
  const ms = m ? tr('goals.phase_time.months', '{{n}} mo', { n: m }) : ''
  return [ys, ms].filter(Boolean).join(' ') || tr('goals.phase_time.months', '{{n}} mo', { n: 0 })
}

/** A phase's dates on a card: "Sep 2027 – Jun 2028", or when it starts and a nudge when its length isn't picked. */
export function spanText(doc: LifeDoc, p: Phase): string {
  return p.undated ? tr('goals.phase_time.from_how_long', 'From {{month}} · how long?', { month: monthText(p.starts!) }) : `${monthText(p.starts!)} – ${monthText(lastMonthOf(doc, p))}`
}

const LENGTHS = [6, 12, 24, 48]

/** Quick lengths, then the month it ends: the last month inside it, as everywhere else. */
export function LengthPicker({ start, months, picked, disabled, onPick }: { start: number; months: number; picked: boolean; disabled?: boolean; onPick: (months: number) => void }) {
  useTranslation()
  const end = start + Math.max(1, months) - 1
  return <div className="grid gap-3">
    <div className="flex flex-wrap gap-1.5">
      {LENGTHS.map((m) => <button key={m} type="button" disabled={disabled} aria-pressed={picked && months === m} onClick={() => onPick(m)}
        className={cn('rounded-full px-3.5 py-1.5 text-sm font-extrabold shadow-[0_0_0_1.5px_hsl(var(--border))] disabled:opacity-50', picked && months === m ? 'bg-foreground text-background shadow-none' : 'bg-card')}>{lengthText(m)}</button>)}
    </div>
    <div className="grid gap-1">
      <span className="text-sm font-bold text-muted-foreground">{tr('goals.phase_time.ends', 'Ends')}</span>
      {disabled ? <span className="font-extrabold">{monthText(end)}</span>
        : <MonthPicker value={ym(end)} onChange={(v) => { const m = mi(v) - start + 1; if (m >= 1) onPick(m) }} />}
    </div>
  </div>
}

/**
 * When a phase starts and ends. Its start is the month the phase before it ends (on the way being
 * looked at), so changing it changes that one too; changing its end moves everything after it.
 */
export function TimeEditor({ doc, phase, fixed, onLength, onStart }: { doc: LifeDoc; phase: Phase; fixed: 'start' | 'all' | null; onLength: (months: number) => void; onStart: (month: number) => void }) {
  useTranslation()
  const start = mi(phase.starts!), on = wayOf(doc)
  const back = (x: Phase) => parents(doc, x).find((q) => on.has(q.id)) || parents(doc, x)[0]
  let before = back(phase)
  for (let n = 0; before?.pass && n < 50; n++) before = back(before)
  const after = [...below(doc, phase.id)].map((id) => byId(doc, id)).filter((q) => q && on.has(q.id)).length
  const months = lenOf(phase) || Math.max(1, phase.months || 12)
  return <div className="grid gap-4">
    <div className="grid gap-1">
      <span className="text-sm font-bold text-muted-foreground">{fixed ? tr('goals.phase_page.started', 'Started') : tr('goals.phase_time.starts', 'Starts')}</span>
      {fixed ? <span className="font-extrabold">{monthText(start)}</span> : <MonthPicker value={phase.starts!} onChange={(v) => onStart(mi(v))} />}
      {!fixed ? <small className="text-xs font-semibold text-muted-foreground">{before
        ? tr('goals.phase_time.month_after_before_ends', 'The month after {{title}} ends, so changing it changes that too.', { title: before.title })
        : tr('goals.phase_time.your_plan_starts_here', 'Your plan starts here.')}</small> : null}
    </div>
    <div className="grid gap-1">
      <span className="text-sm font-bold text-muted-foreground">{phase.undated ? tr('goals.phase_time.how_long', 'How long?') : tr('goals.phase_time.lasts', 'Lasts {{length}}', { length: lengthText(months) })}</span>
      <LengthPicker start={start} months={months} picked={!phase.undated} disabled={fixed === 'all'} onPick={onLength} />
    </div>
    {fixed !== 'all' ? <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={() => onLength(months + 12)} className="rounded-full bg-muted px-3.5 py-1.5 text-sm font-extrabold hover:bg-muted/70">{tr('goals.phase_time.a_year_longer', 'A year longer')}</button>
      {after ? <small className="text-xs font-semibold text-muted-foreground">{after === 1 ? tr('goals.phase_time.one_later_moves', 'The phase after it moves with its end.') : tr('goals.phase_time.later_move', 'The {{n}} phases after it move with its end.', { n: after })}</small> : null}
    </div> : null}
  </div>
}
