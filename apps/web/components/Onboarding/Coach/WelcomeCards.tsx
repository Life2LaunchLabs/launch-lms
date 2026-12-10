'use client'

import React from 'react'
import { toast } from 'react-hot-toast'
import { Briefcase, CalendarBlank, CaretDown, Check, Hourglass, PencilSimple, Sparkle, Student } from '@phosphor-icons/react'
import { tr } from '@/lib/tr'
import { KINDS, LEVELS } from '@components/Goals/phases/setup'
import { coachOnboardingApi, type CoachOnboardingResult } from '@services/onboarding/coach'
import type { PhaseActivity, PhaseCardValue, PlanCardValue, SuggestedPhase, SuggestedPlan } from '@services/onboarding/welcome'

/** How long a phase can be set to last, in months. */
export const LENGTHS = [3, 6, 9, 12, 18, 24, 36, 48]

export function lengthLabel(months: number): string {
  if (months < 12) return tr('coach_onboarding.months', '{{count}} months', { count: months })
  if (months === 12) return tr('coach_onboarding.one_year', '1 year')
  if (months === 18) return tr('coach_onboarding.year_and_half', '1½ years')
  return tr('coach_onboarding.years', '{{count}} years', { count: months / 12 })
}

/** The months a phase can start in: six years back (a phase they're already in) to two years ahead, newest last. */
export function startMonths(now: Date, current?: string): string[] {
  const out: string[] = []
  for (let back = -72; back <= 24; back += 1) {
    const at = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + back, 1))
    out.push(`${at.getUTCFullYear()}-${String(at.getUTCMonth() + 1).padStart(2, '0')}`)
  }
  return current && !out.includes(current) ? [...out, current].sort() : out
}

export function monthLabel(month: string): string {
  const [year, number] = month.split('-').map(Number)
  if (!year || !number) return month
  return new Date(Date.UTC(year, number - 1, 1)).toLocaleDateString(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' })
}

/** The phase as it will be kept: what was suggested, with the learner's changes. A school level only goes with learning. */
export function phaseValue(title: string, starts: string, months: number, kind: string, level: string): PhaseCardValue {
  const activity: PhaseActivity | null = kind ? { kind: kind as PhaseActivity['kind'], ...(kind === 'learning' && level ? { level } : {}) } : null
  return { title: title.trim(), starts, months, activity }
}

const kept = (value: unknown, fallback: PhaseCardValue): PhaseCardValue =>
  value && typeof value === 'object' && 'title' in value ? value as PhaseCardValue : fallback

// Flat, like every coach activity's buttons (DEV-356): no raised bottom edge.
const pushButton = 'mt-4 h-12 w-full rounded-[14px] border-2 border-brand bg-brand text-[13px] font-extrabold uppercase tracking-[0.08em] text-white transition-colors hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50'
const pill = 'relative inline-flex h-10 items-center gap-1.5 rounded-full border-[1.5px] border-border bg-background px-3.5 text-[15px] font-semibold text-foreground'

/** A fact on the card. Live, it's a pill that opens its choices (a native select, so it works on every phone). */
function Fact({ icon, label, live, value, options, onChange }: {
  icon: React.ReactNode; label: string; live: boolean; value: string
  options: Array<{ value: string; label: string }>
  onChange: (value: string) => void // eslint-disable-line no-unused-vars
}) {
  const shown = options.find((option) => option.value === value)?.label || value
  if (!live) return <span className={pill} data-fact>{icon}{shown}</span>
  return <label className={`${pill} cursor-pointer pr-8 transition-colors focus-within:border-brand hover:border-brand/60`} data-fact>
    {icon}<span>{shown}</span>
    <CaretDown size={14} weight="bold" className="absolute right-3 text-muted-foreground" aria-hidden="true" />
    <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} className="absolute inset-0 cursor-pointer appearance-none opacity-0">
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  </label>
}

/**
 * Welcome's current-phase card (Henry, 2026-12-08): a little card of the phase itself, not a form. Its name, when it
 * started or starts, how long it lasts and what they're doing are filled in from the answers, and each one is a tap
 * to change. Nothing is assumed: Looks good keeps it as shown.
 */
export function PhaseCard({ suggested, value, live, onKeep }: { suggested: SuggestedPhase | null; value: unknown; live: boolean; onKeep?: (value: PhaseCardValue) => Promise<void> }) { // eslint-disable-line no-unused-vars
  const start = kept(value, suggested || { title: tr('coach_onboarding.getting_started', 'Getting started'), starts: startMonths(new Date())[72], months: 12, activity: null })
  const [title, setTitle] = React.useState(start.title)
  const [starts, setStarts] = React.useState(start.starts)
  const [months, setMonths] = React.useState(start.months)
  const [kind, setKind] = React.useState<string>(start.activity?.kind || '')
  const [level, setLevel] = React.useState<string>(start.activity?.level || '')
  const [busy, setBusy] = React.useState(false)
  const now = startMonths(new Date())[72]
  const said = live ? null : kept(value, start)
  const show = said || { title, starts, months, activity: phaseValue(title, starts, months, kind, level).activity }
  const keep = async () => {
    if (!onKeep || !title.trim() || busy) return
    setBusy(true)
    try { await onKeep(phaseValue(title, starts, months, kind, level)) } finally { setBusy(false) }
  }
  const later = { value: '', label: tr('coach_onboarding.doing_later', 'I’ll say later') }
  return <section aria-label={tr('coach_onboarding.current_phase', 'Your current phase')} data-welcome-card="phase"
    className={`overflow-hidden rounded-[22px] border-2 bg-card ${live ? 'border-brand' : 'border-border'}`}>
    {/* The cover takes the activity's brand color (Launch salmon in a coach activity), not a fixed blue (DEV-356). */}
    <div className="relative h-[88px] overflow-hidden bg-[linear-gradient(135deg,hsl(var(--brand)),hsl(var(--brand-ink)))]" aria-hidden="true" data-phase-cover>
      <span className="absolute -right-10 -top-16 size-[180px] rounded-full bg-white/15" />
      <span className="absolute -bottom-20 left-6 size-[140px] rounded-full bg-white/10" />
      <span className="absolute left-4 top-4 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-[0.06em] text-[#10191e]">{tr('coach_onboarding.current_phase', 'Your current phase')}</span>
    </div>
    <div className="px-4 pb-4 pt-3">
      {live ? <label className="group flex items-center gap-2 border-b-2 border-dashed border-transparent pb-0.5 focus-within:border-brand hover:border-border">
        <span className="sr-only">{tr('coach_onboarding.phase_name', 'Name')}</span>
        <input value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} className="min-w-0 flex-1 bg-transparent text-[24px] font-bold leading-tight tracking-[-0.02em] outline-none" />
        <PencilSimple size={18} weight="bold" className="shrink-0 text-muted-foreground" aria-hidden="true" />
      </label> : <p className="text-[24px] font-bold leading-tight tracking-[-0.02em] [word-break:break-word]">{show.title}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Fact live={live} label={tr('coach_onboarding.starts', 'Started or starts')} icon={<CalendarBlank size={16} weight="bold" aria-hidden="true" />} value={show.starts} onChange={setStarts}
          options={startMonths(new Date(), show.starts).map((month) => ({ value: month, label: month <= now ? tr('coach_onboarding.started_on', 'Started {{month}}', { month: monthLabel(month) }) : tr('coach_onboarding.starts_on', 'Starts {{month}}', { month: monthLabel(month) }) }))} />
        <Fact live={live} label={tr('coach_onboarding.lasts', 'Lasts about')} icon={<Hourglass size={16} weight="bold" aria-hidden="true" />} value={String(show.months)} onChange={(next) => setMonths(Number(next))}
          options={[...new Set([...LENGTHS, show.months])].sort((a, b) => a - b).map((count) => ({ value: String(count), label: tr('coach_onboarding.about_length', 'About {{length}}', { length: lengthLabel(count) }) }))} />
        <Fact live={live} label={tr('coach_onboarding.doing', 'What you’re doing')} icon={<Briefcase size={16} weight="bold" aria-hidden="true" />} value={show.activity?.kind || ''} onChange={setKind}
          options={[later, ...KINDS.map((item) => ({ value: item.key, label: item.title }))]} />
        {show.activity?.kind === 'learning' ? <Fact live={live} label={tr('coach_onboarding.school_level', 'Where you’re learning')} icon={<Student size={16} weight="bold" aria-hidden="true" />} value={show.activity?.level || ''} onChange={setLevel}
          options={[later, ...LEVELS.map((item) => ({ value: item.key, label: item.title }))]} /> : null}
      </div>
      {live ? <button type="button" onClick={() => void keep()} disabled={!title.trim() || busy} className={pushButton}>{tr('coach_onboarding.looks_good', 'Looks good')}</button> : null}
    </div>
  </section>
}

/**
 * Welcome's first-plan card (Henry, 2026-12-08): the starter plan the goal answer leads to, as a little card of the
 * plan, with the phase's other plans to swap it for. Looks good keeps the one shown.
 */
export function PlanCard({ suggested, value, live, token, onKeep }: { suggested: SuggestedPlan | null; value: unknown; live: boolean; token: string; onKeep?: (value: PlanCardValue) => Promise<void> }) { // eslint-disable-line no-unused-vars
  const keptGoal = value && typeof value === 'object' && 'goal' in value ? (value as PlanCardValue).goal : null
  const [goal, setGoal] = React.useState<string | null>(keptGoal)
  const [result, setResult] = React.useState<CoachOnboardingResult | null>(suggested)
  const [busy, setBusy] = React.useState(false)
  const picked = goal || suggested?.goal || null
  React.useEffect(() => {
    // A plan kept earlier, other than the answer's, shows as kept.
    if (!keptGoal || !suggested?.phase_key || keptGoal === suggested.goal) return
    coachOnboardingApi.preview({ phase: suggested.phase_key, goal: keptGoal }, token).then(setResult).catch(() => {})
  }, [keptGoal, suggested?.phase_key]) // eslint-disable-line react-hooks/exhaustive-deps
  const swap = async (key: string) => {
    if (!suggested?.phase_key || busy) return
    setBusy(true)
    try {
      setResult(await coachOnboardingApi.preview({ phase: suggested.phase_key, goal: key }, token))
      setGoal(key)
    } catch {
      toast.error(tr('coach_onboarding.preview_failed', 'Coach couldn’t put a plan together. Try again.'))
    } finally { setBusy(false) }
  }
  const keep = async () => {
    if (!onKeep || busy) return
    setBusy(true)
    try { await onKeep({ goal }) } finally { setBusy(false) }
  }
  const preview = result?.plan_preview
  const others = live ? (suggested?.other_goals || []).filter((item) => item.key !== picked) : []
  return <section aria-label={tr('coach_onboarding.first_plan', 'Your first plan')} data-welcome-card="plan"
    className={`overflow-hidden rounded-[22px] border-2 bg-card ${live ? 'border-brand' : 'border-border'}`}>
    <div className="bg-brand px-4 py-3.5 text-white">
      <p className="text-[11px] font-extrabold uppercase tracking-[0.06em] text-white/85">{tr('coach_onboarding.first_plan', 'Your first plan')}</p>
      <p className="mt-0.5 text-[22px] font-bold leading-tight tracking-[-0.02em]">{result?.goal_title || preview?.title || tr('coach_onboarding.no_plan_yet', 'A plan for this is on its way')}</p>
    </div>
    <div className="px-4 pb-4 pt-3">
      {preview ? <>
        <p className="text-[12px] font-extrabold uppercase tracking-[0.06em] text-muted-foreground">{tr('coach_onboarding.stage', 'Stage 1 · {{title}}', { title: preview.stage.title })}</p>
        <ul className="mt-2 grid gap-2">{preview.stage.steps.slice(0, 4).map((step, index) => <li key={index} className="flex items-center gap-2.5 text-[15px] font-semibold">
          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand-ink"><Sparkle size={14} weight="fill" aria-hidden="true" /></span>{step.title}</li>)}</ul>
        {preview.stage.steps.length > 4 || preview.more_stages ? <p className="mt-2 text-[13px] text-muted-foreground">
          {preview.more_stages === 1 ? tr('coach_onboarding.one_more_stage', '+ 1 more stage') : preview.more_stages ? tr('coach_onboarding.more_stages', '+ {{count}} more stages', { count: preview.more_stages }) : tr('coach_onboarding.more_steps', '+ more steps')}</p> : null}
      </> : <p className="text-[15px] text-muted-foreground">{tr('coach_onboarding.no_plan_body', 'Your phase is ready now; your plan shows up in it once it’s published.')}</p>}
      {others.length ? <div className="mt-4">
        <p className="text-[13px] font-semibold text-muted-foreground">{tr('coach_onboarding.or_another', 'Or pick another')}</p>
        <div className="mt-2 flex flex-wrap gap-2">{others.map((item) => <button key={item.key} type="button" onClick={() => void swap(item.key)} disabled={busy}
          className="inline-flex h-9 items-center rounded-full border-[1.5px] border-border bg-background px-3 text-[14px] font-semibold hover:border-brand/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50">{item.label}</button>)}</div>
      </div> : null}
      {live ? <button type="button" onClick={() => void keep()} disabled={busy} className={pushButton}>
        <span className="inline-flex items-center gap-1.5"><Check size={14} weight="bold" aria-hidden="true" />{tr('coach_onboarding.looks_good', 'Looks good')}</span></button> : null}
    </div>
  </section>
}
