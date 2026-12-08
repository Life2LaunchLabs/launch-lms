'use client'

import React from 'react'
import { toast } from 'react-hot-toast'
import { Loader2, Sparkles } from 'lucide-react'
import { tr } from '@/lib/tr'
import { Button } from '@components/ui/button'
import { KINDS, LEVELS } from '@components/Goals/phases/setup'
import { coachOnboardingApi, type CoachOnboardingResult, type LifePhaseKey } from '@services/onboarding/coach'
import type { PhaseActivity, WelcomeEnding as Ending, WelcomeFinish } from '@services/onboarding/welcome'
import CoachSpot from './CoachSpot'

/** How long a phase can be set to last, in months. */
export const LENGTHS = [3, 6, 9, 12, 18, 24, 36, 48]

export function lengthLabel(months: number): string {
  if (months < 12) return tr('coach_onboarding.months', '{{count}} months', { count: months })
  if (months === 12) return tr('coach_onboarding.one_year', '1 year')
  if (months === 18) return tr('coach_onboarding.year_and_half', '1½ years')
  return tr('coach_onboarding.years', '{{count}} years', { count: months / 12 })
}

/** The first phase as it will be saved: what was suggested, with the learner's changes. */
export function phaseToSave(title: string, starts: string, months: number, kind: string, level: string, goal: string | null): WelcomeFinish {
  const activity: PhaseActivity | null = kind ? { kind: kind as PhaseActivity['kind'], ...(kind === 'learning' && level ? { level } : {}) } : null
  return { phase_title: title.trim(), starts, months, activity, goal }
}

const field = 'h-11 w-full rounded-xl border-2 border-border bg-background px-3 text-base font-medium outline-none focus:border-[var(--org-primary-color)]'

/**
 * Welcome's ending (GS-1, CH-06): the first phase and the starter plan placed in it. Nothing about the phase is assumed
 * (Henry, 2026-12-08): its name, when it starts, how long it lasts and what they're doing are shown filled in, to keep
 * with Looks good or change right here.
 */
export default function WelcomeEnding({ ending, line, token, onChange, onDone }: {
  ending: Ending
  line: (result: CoachOnboardingResult) => string // eslint-disable-line no-unused-vars
  token: string
  onChange: () => void
  onDone: (body: WelcomeFinish) => Promise<void> // eslint-disable-line no-unused-vars
}) {
  const [title, setTitle] = React.useState(ending.phase.title)
  const [starts, setStarts] = React.useState(ending.phase.starts)
  const [months, setMonths] = React.useState(ending.phase.months)
  const [kind, setKind] = React.useState<string>(ending.phase.activity?.kind || '')
  const [level, setLevel] = React.useState<string>(ending.phase.activity?.level || '')
  const [result, setResult] = React.useState<CoachOnboardingResult>(ending)
  const [goal, setGoal] = React.useState<string | null>(null)
  const [others, setOthers] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const ready = Boolean(title.trim() && /^\d{4}-\d{2}$/.test(starts))

  const pickOther = async (key: string) => {
    setOthers(false)
    try {
      setResult(await coachOnboardingApi.preview({ phase: ending.phase_key as LifePhaseKey, goal: key }, token))
      setGoal(key)
    } catch {
      toast.error(tr('coach_onboarding.preview_failed', 'Coach couldn’t put a plan together. Try again.'))
    }
  }

  const done = async () => {
    if (!ready || busy) return
    setBusy(true)
    try { await onDone(phaseToSave(title, starts, months, kind, level, goal)) } finally { setBusy(false) }
  }

  return <div className="fixed inset-0 z-50 overflow-y-auto bg-background" data-welcome-ending>
    <div className="mx-auto flex min-h-full w-full max-w-[560px] flex-col gap-5 px-5 pt-6 sm:pt-12">
      <div className="flex items-start gap-3">
        <CoachSpot emote="cheer" size={56} />
        <p role="status" className="flex-1 rounded-3xl border-2 border-border bg-card px-4 py-3 text-lg font-bold leading-snug">{line(result)}</p>
      </div>

      <section className="rounded-3xl border-2 border-border bg-card p-5" aria-labelledby="first-phase-heading">
        <h2 id="first-phase-heading" className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">{tr('coach_onboarding.first_phase', 'Your first phase')}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{tr('coach_onboarding.check_phase', 'Check these. Change anything that isn’t right.')}</p>
        <div className="mt-4 grid gap-4">
          <label className="grid gap-1.5 text-sm font-semibold">{tr('coach_onboarding.phase_name', 'Name')}
            <input className={field} value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} /></label>
          <div className="grid gap-4 sm:grid-cols-2 sm:gap-3">
            <label className="grid gap-1.5 text-sm font-semibold">{tr('coach_onboarding.starts', 'Started or starts')}
              <input type="month" className={field} value={starts} onChange={(event) => setStarts(event.target.value)} /></label>
            <label className="grid gap-1.5 text-sm font-semibold">{tr('coach_onboarding.lasts', 'Lasts about')}
              <select className={field} value={months} onChange={(event) => setMonths(Number(event.target.value))}>
                {[...new Set([...LENGTHS, months])].sort((a, b) => a - b).map((value) => <option key={value} value={value}>{lengthLabel(value)}</option>)}
              </select></label>
          </div>
          <label className="grid gap-1.5 text-sm font-semibold">{tr('coach_onboarding.doing', 'What you’re doing')}
            <select className={field} value={kind} onChange={(event) => setKind(event.target.value)}>
              <option value="">{tr('coach_onboarding.doing_later', 'I’ll say later')}</option>
              {KINDS.map((item) => <option key={item.key} value={item.key}>{item.title}</option>)}
            </select></label>
          {kind === 'learning' ? <label className="grid gap-1.5 text-sm font-semibold">{tr('coach_onboarding.school_level', 'Where you’re learning')}
            <select className={field} value={level} onChange={(event) => setLevel(event.target.value)}>
              <option value="">{tr('coach_onboarding.doing_later', 'I’ll say later')}</option>
              {LEVELS.map((item) => <option key={item.key} value={item.key}>{item.title}</option>)}
            </select></label> : null}
        </div>
      </section>

      <PlanCard result={result} />

      {others ? <ul className="grid gap-2">
        {ending.other_goals.filter((item) => item.key !== goal).map((item) => <li key={item.key}><Chip onClick={() => void pickOther(item.key)}>{item.label}</Chip></li>)}
      </ul> : <div className="flex flex-wrap gap-2">
        <Chip onClick={onChange}>{tr('coach_onboarding.change_answers', 'Change my answers')}</Chip>
        {ending.other_goals.length ? <Chip onClick={() => setOthers(true)}>{tr('coach_onboarding.other_plans', 'Show me other plans')}</Chip> : null}
      </div>}

      <div className="sticky bottom-0 -mx-5 mt-auto bg-background px-5 pb-6 pt-4">
        <Button variant="brand" size="lg" className="h-14 w-full text-base font-extrabold uppercase tracking-wide" disabled={!ready || busy} onClick={() => void done()}>
          {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}{tr('coach_onboarding.looks_good', 'Looks good, let’s go')}</Button>
      </div>
    </div>
  </div>
}

function Chip({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="inline-flex items-center gap-1.5 rounded-full border-2 border-border bg-card px-3.5 py-2 text-sm font-semibold hover:border-[var(--org-primary-color)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--org-primary-color)]">
    <Sparkles size={14} className="text-[var(--org-primary-color)]" aria-hidden="true" />{children}</button>
}

function PlanCard({ result }: { result: CoachOnboardingResult }) {
  const preview = result.plan_preview
  if (!preview) return null
  return <div className="overflow-hidden rounded-3xl border-2 border-border bg-card shadow-[0_4px_0_hsl(var(--border))]">
    <div className="bg-[var(--org-primary-color)] px-5 py-4 text-[var(--org-on-primary-color,white)]">
      <p className="text-xs font-extrabold uppercase tracking-wider opacity-90">{tr('coach_onboarding.starter_plan', 'Starter plan')}</p>
      <p className="mt-1 text-2xl font-extrabold">{result.goal_title || preview.title}</p>
    </div>
    <div className="grid gap-3 px-5 py-4">
      <p className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">{tr('coach_onboarding.stage', 'Stage 1 · {{title}}', { title: preview.stage.title })}</p>
      <ul className="grid gap-3">{preview.stage.steps.map((step, index) => <li key={index} className="flex items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--org-primary-color)]/10 text-[var(--org-primary-color)]"><Sparkles size={16} aria-hidden="true" /></span>
        <span className="font-semibold">{step.title}</span></li>)}</ul>
      {preview.more_stages ? <p className="text-sm text-muted-foreground">{preview.more_stages === 1 ? tr('coach_onboarding.one_more_stage', '+ 1 more stage') : tr('coach_onboarding.more_stages', '+ {{count}} more stages', { count: preview.more_stages })}</p> : null}
    </div>
  </div>
}
