'use client'

import React from 'react'
import { ArrowLeft, Check, Compass, Lock } from 'lucide-react'

import { Button } from '@components/ui/button'
import ChoiceOptions from '@components/Learning/player/ChoiceOptions'
import { cn } from '@/lib/utils'
import type { PathwayKey, PathwayProfiler, PlanningWorries, ProfilerAnswers } from '@services/portfolio/records'
import { needsTiebreak, ranked, totals, type PathwayShown } from './scoring'

import { tr } from '@/lib/tr'
// The pathway profiler's pages (C-8), the same on the portfolio and in a plan activity: hi, 20 cards rated with five
// stars, the tie-breaker when the top two are close, strengths, global goals, then what's hard about planning,
// which is saved privately on its own (PN-81). The result page is the caller's, so each can save it its own way.

export const PATHWAY_COLORS: Record<PathwayKey, string> = { care: '#ec4899', create: '#f59e0b', build: '#3b82f6', explore: '#14b8a6' }

type Page = 'hi' | 'cards' | 'tiebreak' | 'strengths' | 'causes' | 'worries'
// eslint-disable-next-line no-unused-vars
type Done = (answers: ProfilerAnswers, worries: PlanningWorries) => void

const CHIP = 'inline-flex min-h-11 items-center gap-2 rounded-2xl border-2 px-3.5 py-2 text-left text-[14px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
const chipLook = (on: boolean) => on ? 'border-brand bg-brand-soft text-brand-ink' : 'border-border bg-card text-foreground hover:border-foreground/30'

function Chip({ on, onClick, children, disabled }: { on: boolean; onClick: () => void; children: React.ReactNode; disabled?: boolean }) {
  return <button type="button" aria-pressed={on} disabled={disabled} onClick={onClick} className={cn(CHIP, chipLook(on), 'disabled:opacity-40')}>
    <span className={cn('grid h-5 w-5 shrink-0 place-items-center rounded-md border-2', on ? 'border-brand bg-brand text-white' : 'border-border')} aria-hidden="true">{on ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : null}</span>
    <span className="min-w-0">{children}</span>
  </button>
}

function Heading({ title, detail }: { title: string; detail?: string }) {
  return <div className="grid gap-1"><h2 className="text-[clamp(22px,4vw,28px)] font-extrabold leading-tight">{title}</h2>{detail ? <p className="text-[15px] font-semibold text-muted-foreground">{detail}</p> : null}</div>
}

export function PathwayFlow({ profiler, busy = false, onDone, finishLabel }: { profiler: PathwayProfiler; busy?: boolean; onDone: Done; finishLabel?: string }) {
  const [page, setPage] = React.useState<Page>('hi')
  const [ratings, setRatings] = React.useState<Record<string, number>>({})
  const [tiebreak, setTiebreak] = React.useState<PathwayKey | null>(null)
  const [strengths, setStrengths] = React.useState<string[]>([])
  const [causes, setCauses] = React.useState<string[]>([])
  const [worries, setWorries] = React.useState<PlanningWorries>({ picked: [], other: '' })
  const rated = profiler.cards.filter((card) => card.key in ratings).length
  const card = profiler.cards[Math.min(rated, profiler.cards.length - 1)]
  const sums = totals(profiler, ratings)
  const close = rated === profiler.cards.length && needsTiebreak(profiler, sums)
  const [top, second] = ranked(profiler, sums)
  const label = (key: PathwayKey) => profiler.pathways.find((item) => item.key === key)!

  const rate = (value: number) => {
    const next = { ...ratings, [card.key]: value }
    setRatings(next)
    if (Object.keys(next).length < profiler.cards.length) return
    setPage(needsTiebreak(profiler, totals(profiler, next)) ? 'tiebreak' : 'strengths')
  }
  const backCard = () => {
    if (!rated) return setPage('hi')
    const last = profiler.cards[rated - 1]
    const next = { ...ratings }
    delete next[last.key]
    setRatings(next)
  }
  const toggle = (list: string[], key: string, limit: number) => list.includes(key) ? list.filter((item) => item !== key) : list.length < limit ? [...list, key] : list

  // 1 to 5 rate a card, Backspace goes back, as on the interest quiz.
  React.useEffect(() => {
    if (page !== 'cards') return
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && ['INPUT', 'TEXTAREA'].includes(event.target.tagName)) return
      if (/^[1-5]$/.test(event.key)) { event.preventDefault(); rate(Number(event.key)) } else if (event.key === 'Backspace') { event.preventDefault(); backCard() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const back = (to: Page) => <button type="button" onClick={() => setPage(to)} aria-label={tr('portfolio.pathway.back', 'Back')} className="grid h-9 w-9 shrink-0 place-items-center rounded-full hover:bg-muted"><ArrowLeft className="h-5 w-5" /></button>

  if (page === 'hi') return <section className="grid justify-items-center gap-4 rounded-3xl border border-border bg-card p-6 text-center sm:p-8" data-pathway-page="hi">
    <span className="grid h-14 w-14 place-items-center rounded-2xl bg-brand text-white shadow-[0_4px_0_hsl(var(--brand-ink))]" aria-hidden="true"><Compass className="h-7 w-7" /></span>
    <Heading title={tr('portfolio.pathway.welcome', 'Welcome to your life-launching journey!')} />
    <p className="max-w-md text-[15px] font-semibold text-muted-foreground">{tr('portfolio.pathway.hi_line', 'Rate 20 activities to find the pathway that fits you: Care, Create, Build or Explore. About 5 minutes.')}</p>
    <p className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-muted-foreground"><Lock className="h-3.5 w-3.5" aria-hidden="true" />{tr('portfolio.pathway.only_you', 'Only you see your answers until you share them.')}</p>
    <Button type="button" variant="brand" size="lg" className="w-full max-w-xs" onClick={() => setPage('cards')}>{tr('portfolio.pathway.start', 'Start')}</Button>
  </section>

  if (page === 'cards') return <section className="grid gap-5" data-pathway-page="cards">
    <div className="flex items-center gap-3">
      <button type="button" onClick={backCard} aria-label={tr('portfolio.pathway.back_to_last', 'Back to the last one')} className="grid h-9 w-9 shrink-0 place-items-center rounded-full hover:bg-muted"><ArrowLeft className="h-5 w-5" /></button>
      <div className="h-3 flex-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={profiler.cards.length} aria-valuenow={rated} aria-label={tr('portfolio.pathway.cards_rated', 'Activities rated')}><div className="h-full rounded-full bg-brand transition-[width] duration-300" style={{ width: `${Math.max(3, (rated / profiler.cards.length) * 100)}%` }} /></div>
      <span className="w-14 shrink-0 text-right text-sm font-extrabold tabular-nums text-muted-foreground">{Math.min(rated + 1, profiler.cards.length)}/{profiler.cards.length}</span>
    </div>
    <div key={card.key} className="grid min-h-[180px] place-items-center rounded-3xl border-2 border-border bg-card px-6 py-10 text-center shadow-[0_5px_0_hsl(var(--border))] motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-right-4">
      <div className="grid gap-2">
        <p className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">{tr('portfolio.pathway.how_much', 'How much would you enjoy this?')}</p>
        <h2 className="text-[clamp(24px,5vw,34px)] font-extrabold leading-tight">{card.title}</h2>
        <p className="text-[15px] font-semibold text-muted-foreground">{card.line}</p>
      </div>
    </div>
    {/* The same five stars a plan's activity rates with (DEV-354): 1 = Not for me … 5 = Love it, the picked words underneath. */}
    <ChoiceOptions style="stars" multiple={false} options={profiler.scale.map((option) => ({ id: String(option.value), text: option.label }))}
      selected={ratings[card.key] ? [String(ratings[card.key])] : []} onToggle={(id) => rate(Number(id))} />
    <p className="hidden text-center text-xs font-semibold text-muted-foreground sm:block">{tr('portfolio.pathway.keys_tip', 'Tip: press 1 to 5 to answer.')}</p>
  </section>

  if (page === 'tiebreak' && close) return <section className="grid gap-5" data-pathway-page="tiebreak">
    <div className="flex items-start gap-3">{back('cards')}<Heading title={tr('portfolio.pathway.better_saturday', 'Which sounds like a better Saturday?')} detail={tr('portfolio.pathway.close_call', '{{a}} and {{b}} came out close. Pick the one that sounds more like you.', { a: label(top).label, b: label(second).label })} /></div>
    <div className="grid gap-3 sm:grid-cols-2">{[top, second].map((key) => <button key={key} type="button" aria-pressed={tiebreak === key} onClick={() => { setTiebreak(key); setPage('strengths') }}
      className={cn('grid min-h-28 content-center gap-1 rounded-3xl border-2 p-5 text-left shadow-[0_4px_0_hsl(var(--border))] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', tiebreak === key ? 'border-brand bg-brand-soft' : 'border-border bg-card hover:border-foreground/30')}>
      <b className="text-[17px] font-extrabold leading-snug">{label(key).saturday}</b>
      <small className="text-[13px] font-bold" style={{ color: PATHWAY_COLORS[key] }}>{label(key).label}</small>
    </button>)}</div>
    <button type="button" onClick={() => { setTiebreak(null); setPage('strengths') }} className="w-fit justify-self-center rounded-lg px-2 py-1 text-sm font-bold text-muted-foreground hover:text-foreground">{tr('portfolio.pathway.skip', 'Skip, keep both')}</button>
  </section>

  if (page === 'tiebreak' || page === 'strengths') return <section className="grid gap-5" data-pathway-page="strengths">
    <div className="flex items-start gap-3">{back(close ? 'tiebreak' : 'cards')}<Heading title={tr('portfolio.pathway.good_at', 'What are you naturally good at?')} detail={tr('portfolio.pathway.pick_up_to', 'Pick up to {{count}}. They go on your portfolio as strengths.', { count: profiler.max_strengths })} /></div>
    <div className="flex flex-wrap gap-2">
      {profiler.strengths.map((item) => <Chip key={item.key} on={strengths.includes(item.key)} disabled={!strengths.includes(item.key) && strengths.filter((key) => key !== 'unsure').length >= profiler.max_strengths}
        onClick={() => setStrengths(toggle(strengths.filter((key) => key !== 'unsure'), item.key, profiler.max_strengths))}>{item.label}</Chip>)}
      <Chip on={strengths.includes('unsure')} onClick={() => setStrengths(strengths.includes('unsure') ? [] : ['unsure'])}>{tr('portfolio.pathway.still_figuring', 'Still figuring it out')}</Chip>
    </div>
    <Button type="button" variant="brand" size="lg" className="w-full sm:w-fit sm:min-w-48" disabled={!strengths.length} onClick={() => setPage('causes')}>{tr('portfolio.pathway.continue', 'Continue')}</Button>
  </section>

  if (page === 'causes') return <section className="grid gap-5" data-pathway-page="causes">
    <div className="flex items-start gap-3">{back('strengths')}<Heading title={tr('portfolio.pathway.goals_matter', 'Which global goals matter most to you?')} detail={tr('portfolio.pathway.pick_one_to', 'Pick 1 to {{count}}. They go on your portfolio as causes you care about.', { count: profiler.max_causes })} /></div>
    <div className="grid gap-2 sm:grid-cols-2">{profiler.causes.map((item) => <Chip key={item.key} on={causes.includes(item.key)} disabled={!causes.includes(item.key) && causes.length >= profiler.max_causes} onClick={() => setCauses(toggle(causes, item.key, profiler.max_causes))}>
      <b className="block text-[14px] font-extrabold">{item.title}</b><small className="block text-[12.5px] font-semibold text-muted-foreground">{item.label}</small>
    </Chip>)}</div>
    <Button type="button" variant="brand" size="lg" className="w-full sm:w-fit sm:min-w-48" disabled={!causes.length} onClick={() => setPage('worries')}>{tr('portfolio.pathway.continue', 'Continue')}</Button>
  </section>

  return <section className="grid gap-5" data-pathway-page="worries">
    <div className="flex items-start gap-3">{back('causes')}<Heading title={tr('portfolio.pathway.hard_about_planning', 'What’s hard about planning your future?')} detail={tr('portfolio.pathway.tap_all', 'Tap all that fit, or type your own.')} /></div>
    <p className="flex items-start gap-2 rounded-2xl bg-muted px-4 py-3 text-[13.5px] font-semibold text-muted-foreground"><Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{tr('portfolio.pathway.private_note', 'Only you and Coach see this. It’s never on your portfolio or shown to staff.')}</p>
    <div className="flex flex-wrap gap-2">{profiler.worries.map((item) => <Chip key={item.key} on={worries.picked.includes(item.key)} onClick={() => setWorries({ ...worries, picked: toggle(worries.picked, item.key, profiler.worries.length) })}>{item.label}</Chip>)}</div>
    <label className="grid gap-1.5 text-sm font-bold">{tr('portfolio.pathway.something_else', 'Something else')}
      <input value={worries.other} maxLength={200} onChange={(event) => setWorries({ ...worries, other: event.target.value })} className="h-11 rounded-xl border-2 border-border bg-card px-3 text-[15px] font-semibold outline-none focus:border-brand" />
    </label>
    <Button type="button" variant="brand" size="lg" className="w-full sm:w-fit sm:min-w-48" disabled={busy} onClick={() => onDone({ ratings, tiebreak: close ? tiebreak : null, strengths, causes }, worries)}>
      {busy ? tr('portfolio.pathway.working', 'Working out your pathway…') : finishLabel || tr('portfolio.pathway.see_result', 'See my pathway')}
    </Button>
  </section>
}

/** The result: the pathway and what it means, all four as bars, and the three cards rated highest. */
export function PathwayResult({ profiler, shown, children }: { profiler: Pick<PathwayProfiler, 'pathways' | 'min' | 'max'>; shown: PathwayShown; children?: React.ReactNode }) {
  const found = profiler.pathways.find((item) => item.key === shown.pathway)
  const also = profiler.pathways.find((item) => item.key === shown.also)
  return <section className="grid gap-5 rounded-3xl border border-border bg-card p-5 sm:p-7" data-pathway-page="result">
    <div className="grid gap-1.5">
      <small className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">{tr('portfolio.pathway.your_pathway', 'Your pathway')}</small>
      <h2 className="text-[clamp(28px,6vw,40px)] font-black leading-none" style={found ? { color: PATHWAY_COLORS[found.key] } : undefined}>
        {found ? also ? tr('portfolio.pathway.with_a_lot_of', '{{a}}, with a lot of {{b}}', { a: found.label, b: also.label }) : found.label : tr('portfolio.pathway.still_exploring', 'Still exploring')}
      </h2>
      <p className="max-w-xl text-[15px] font-semibold text-muted-foreground">{found ? found.meaning : tr('portfolio.pathway.exploring_line', 'Nothing stood out yet, and that’s fine. Coach can talk it through with you.')}</p>
    </div>
    <PathwayBars profiler={profiler} scores={shown.scores} first={shown.pathway} />
    {shown.top_cards.length ? <div className="grid gap-2">
      <small className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">{tr('portfolio.pathway.loved_most', 'What you liked most')}</small>
      <ul className="flex flex-wrap gap-1.5">{shown.top_cards.map((title) => <li key={title} className="inline-flex h-8 items-center rounded-full border-2 border-border bg-card px-3 text-[13px] font-bold">{title}</li>)}</ul>
    </div> : null}
    {children}
  </section>
}

export function PathwayBars({ profiler, scores, first }: { profiler: Pick<PathwayProfiler, 'pathways' | 'min' | 'max'>; scores: Partial<Record<PathwayKey, number>>; first?: PathwayKey | null }) {
  // Most to least, each pathway's name in its own colour (Henry, 2026-12-08). A tie-breaker's extra point can
  // take a score one past the top, so the bar stops at full.
  const span = profiler.max - profiler.min
  const rows = barOrder(profiler, scores, first).map((key) => profiler.pathways.find((item) => item.key === key)!)
  return <div className="grid w-full gap-2.5" role="list" data-pathway-bars>{rows.map((item) => {
    const value = Number(scores[item.key] || 0)
    return <div key={item.key} role="listitem" aria-label={`${item.label} ${value} of ${profiler.max}`} className="grid grid-cols-[5.5rem_minmax(0,1fr)_2rem] items-center gap-2.5">
      <span className="truncate text-left text-[16px] font-black" style={{ color: PATHWAY_COLORS[item.key] }}>{item.label}</span>
      <span className="h-4 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full" style={{ width: `${Math.min(100, Math.max(4, Math.round(((value - profiler.min) / span) * 100)))}%`, background: PATHWAY_COLORS[item.key] }} /></span>
      <span className="text-right text-[13px] font-bold tabular-nums text-muted-foreground">{value}</span>
    </div>
  })}</div>
}

/**
 * The bars' order: most to least, in the profiler's order on ties, except that the pathway the result names
 * comes first. After a tie-breaker the named one can be level with, or a point under, another (DEV-366).
 */
export function barOrder(profiler: Pick<PathwayProfiler, 'pathways'>, scores: Partial<Record<PathwayKey, number>>, first?: PathwayKey | null): PathwayKey[] {
  const order = profiler.pathways.map((item) => item.key)
  const rank = (key: PathwayKey) => (key === first ? 0 : 1)
  return [...order].sort((a, b) => rank(a) - rank(b) || Number(scores[b] || 0) - Number(scores[a] || 0) || order.indexOf(a) - order.indexOf(b))
}

/** What the four pathways are called and their range, for drawing a saved result without loading the profiler. */
export const PATHWAY_SCALE = {
  min: 5, max: 25,
  get pathways() {
    return [
      { key: 'care' as const, label: tr('portfolio.pathway.care', 'Care'), meaning: '', saturday: '' },
      { key: 'create' as const, label: tr('portfolio.pathway.create', 'Create'), meaning: '', saturday: '' },
      { key: 'build' as const, label: tr('portfolio.pathway.build', 'Build'), meaning: '', saturday: '' },
      { key: 'explore' as const, label: tr('portfolio.pathway.explore', 'Explore'), meaning: '', saturday: '' },
    ]
  },
}
