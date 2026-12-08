'use client'

import React from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { mutate as refresh } from 'swr'
import { toast } from 'react-hot-toast'
import { Briefcase, Compass, GraduationCap, Loader2, Send, Sparkles, User, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { greetingName, firstNameOf } from '@/lib/names'
import { Button } from '@components/ui/button'
import { useLHSession } from '@components/Contexts/LHSessionContext'
import { useOrg } from '@components/Contexts/OrgContext'
import useLifePlan from '@components/Goals/phases/useLifePlan'
import { getUriWithOrg, routePaths } from '@services/config/config'
import { lifeUrl } from '@services/life/life'
import { useOnScreenKeyboard } from '@/lib/onScreenKeyboard'
import {
  coachOnboardingApi, type CoachOnboardingAnswers, type CoachOnboardingChoices, type CoachOnboardingResult, type LifePhaseKey,
} from '@services/onboarding/coach'
import CoachSpot from './CoachSpot'

type Beat = 'name' | 'phase' | 'goal' | 'thinking' | 'plan'
const BEATS: Beat[] = ['name', 'phase', 'goal', 'thinking', 'plan']
const PHASE_ICONS: Record<string, React.ComponentType<{ size?: number; 'aria-hidden'?: boolean }>> = {
  middle: User, high: Compass, college: GraduationCap, working: Briefcase,
}

/** Where to go once onboarding is done: an invitation the learner came from wins, otherwise their new plan or phase. */
export function landingPath(orgSlug: string, result: Pick<CoachOnboardingResult, 'goal_uuid' | 'phase_id'>, next: string | null): string {
  if (next && next.startsWith('/') && !next.startsWith('//') && next.includes('/invitation')) return next
  if (result.goal_uuid) return getUriWithOrg(orgSlug, routePaths.org.plan(result.goal_uuid))
  return getUriWithOrg(orgSlug, result.phase_id ? routePaths.org.phase(result.phase_id) : routePaths.org.plans())
}

/** What Coach says on the last beat (CH-06, CH-08). */
type NamedUser = { preferred_name?: string | null; first_name?: string | null; last_name?: string | null; username?: string | null } | null | undefined

/** The name question's choices (CH-03): the names already on the account, short first, at most three. */
export function nameChoices(user: NamedUser): string[] {
  const first = greetingName(user)
  const full = [user?.first_name, user?.last_name].map((part) => (part || '').trim()).filter(Boolean).join(' ')
  const seen = new Set<string>()
  return [first, full, (user?.username || '').trim()].filter((name) => {
    const key = name.toLowerCase()
    if (!name || seen.has(key)) return false
    seen.add(key)
    return true
  }).slice(0, 3)
}

export function planLine(name: string, result: CoachOnboardingResult): string {
  if (!result.phase_key) {
    return result.plan_preview
      ? tr('coach_onboarding.plan_skipped', 'No problem{{comma}}{{name}}. Here’s a plan for looking around. It lives in {{phase}} until you pick a phase.', { comma: name ? ', ' : '', name, phase: result.phase_title })
      : tr('coach_onboarding.phase_only_skipped', 'No problem{{comma}}{{name}}. Your first phase is {{phase}}. You can rename it or change it any time.', { comma: name ? ', ' : '', name, phase: result.phase_title })
  }
  return result.plan_preview
    ? tr('coach_onboarding.plan_ready', 'Here’s your first plan. It lives in {{phase}}, your first phase. Want to start?', { phase: result.phase_title })
    : tr('coach_onboarding.phase_ready', 'Your first phase, {{phase}}, is ready. Let’s take a look.', { phase: result.phase_title })
}

/**
 * A new learner's first minutes: a full-screen conversation with Coach (GS-1, CH-01 to CH-09). Coach asks
 * one thing at a time (what to call them, where they are in life, the biggest thing on their mind); every
 * question offers choices, takes a typed answer, and can be skipped. It ends on the starter plan placed in
 * their new first phase.
 */
export default function CoachOnboarding() {
  const router = useRouter()
  const params = useSearchParams()
  const org = useOrg() as any
  const session = useLHSession() as any
  const token: string | undefined = session?.data?.tokens?.access_token
  const accountName = greetingName(session?.data?.user)
  const nameOptions = nameChoices(session?.data?.user)
  const { doc, isLoading } = useLifePlan(token)
  const [choices, setChoices] = React.useState<CoachOnboardingChoices | null>(null)
  const [beat, setBeat] = React.useState<Beat>('name')
  const [answers, setAnswers] = React.useState<CoachOnboardingAnswers>({})
  const [said, setSaid] = React.useState<Partial<Record<Beat, string>>>({})
  const [typed, setTyped] = React.useState('')
  const [why, setWhy] = React.useState(false)
  const [others, setOthers] = React.useState(false)
  const [result, setResult] = React.useState<CoachOnboardingResult | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [typing, setTyping] = React.useState(false)
  // Moment page rule: nothing is focused on arrival, and while the keyboard is up the page fits above it.
  const keyboard = useOnScreenKeyboard(typing)
  const done = React.useRef(false)
  const next = params.get('next')

  React.useEffect(() => { coachOnboardingApi.choices().then(setChoices).catch(() => toast.error(tr('coach_onboarding.load_failed', 'Coach couldn’t load. Try again in a moment.'))) }, [])
  // Someone who already has a phase is past onboarding.
  React.useEffect(() => {
    if (!isLoading && doc?.phases?.length && !done.current) router.replace(getUriWithOrg(org?.slug, routePaths.org.plans()))
  }, [isLoading, doc]) // eslint-disable-line react-hooks/exhaustive-deps

  const name = firstNameOf(answers.name || '') || accountName
  const phaseKey = (answers.phase || (answers.phase_text ? 'other' : null)) as LifePhaseKey | null
  const goalChoices = choices?.goals[phaseKey || 'other'] || []

  const think = async (final: CoachOnboardingAnswers) => {
    setBeat('thinking')
    setTyped('')
    if (!token) return
    try {
      setResult(await coachOnboardingApi.preview(final, token))
      setBeat('plan')
    } catch {
      toast.error(tr('coach_onboarding.preview_failed', 'Coach couldn’t put a plan together. Try again.'))
      setBeat('goal')
    }
  }

  const answer = (patch: CoachOnboardingAnswers, text: string) => {
    const merged = { ...answers, ...patch }
    setAnswers(merged)
    setSaid({ ...said, [beat]: text })
    setTyped('')
    setTyping(false)
    setWhy(false)
    if (beat === 'name') setBeat('phase')
    else if (beat === 'phase') setBeat('goal')
    else void think(merged)
  }

  /** A skipped question keeps its default (CH-08). */
  const skip = () => {
    if (beat === 'name') answer({ name: null }, '')
    else if (beat === 'phase') answer({ phase: null, phase_text: null }, '')
    else if (beat === 'goal') answer({ goal: null, goal_text: null }, '')
  }

  const submitTyped = () => {
    const text = typed.trim()
    if (!text && beat !== 'name') return
    if (beat === 'name') answer({ name: text || null }, text || accountName)
    else if (beat === 'phase') answer({ phase: 'other', phase_text: text }, text)
    else if (beat === 'goal') answer({ goal: null, goal_text: text }, text)
  }

  const finish = async (final: CoachOnboardingAnswers = answers) => {
    if (busy || !token) return
    setBusy(true)
    try {
      done.current = true
      const saved = await coachOnboardingApi.finish(final, token)
      await refresh(lifeUrl('/plan'))
      router.replace(landingPath(org?.slug || '', saved, next))
    } catch {
      done.current = false
      toast.error(tr('coach_onboarding.finish_failed', 'Coach couldn’t save that. Try again.'))
      setBusy(false)
    }
  }

  const step = BEATS.indexOf(beat)
  // What the learner just said, shown above Coach's next line.
  const echo = beat === 'phase' ? said.name : beat === 'goal' ? said.phase : beat === 'thinking' ? said.goal : null
  const asking = beat === 'name' || beat === 'phase' || beat === 'goal'
  const line = beat === 'name'
    ? tr('coach_onboarding.hello', 'Hey, I’m Coach! I help you figure out what’s next, then make a plan for it. What should I call you?')
    : beat === 'phase'
      ? (name ? tr('coach_onboarding.where_named', 'Nice to meet you, {{name}}! Where are you at right now?', { name }) : tr('coach_onboarding.where', 'Nice to meet you! Where are you at right now?'))
      : beat === 'goal'
        ? (why
          ? tr('coach_onboarding.why', 'So your first plan is about what you actually came for. You can change it, or add more, any time.')
          : said.phase ? tr('coach_onboarding.goal_after_phase', '{{phase}}, nice. What’s the biggest thing on your mind?', { phase: said.phase }) : tr('coach_onboarding.goal', 'What’s the biggest thing on your mind?'))
        : beat === 'thinking'
          ? (answers.goal_text ? tr('coach_onboarding.thinking_typed', 'Got it: {{goal}}. Putting a starter plan together…', { goal: answers.goal_text }) : tr('coach_onboarding.thinking', 'Got it. Putting a starter plan together…'))
          : result ? planLine(name, result) : ''

  // With the keyboard up, the name question uses the small face beside Coach's line, as the later questions do.
  const bigCoach = beat === 'name' && !keyboard.open

  return <div className="fixed inset-0 z-50 overflow-y-auto bg-background"
    style={keyboard.height ? { top: keyboard.top, bottom: 'auto', height: keyboard.height } : undefined}>
    <div className="mx-auto flex min-h-full w-full max-w-[560px] flex-col gap-5 px-5 pt-5 sm:pt-12">
      <div className="flex items-center gap-4">
        <button type="button" onClick={() => void finish()} disabled={busy} aria-label={tr('coach_onboarding.close', 'Skip the rest and finish')}
          className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-muted"><X size={22} aria-hidden="true" /></button>
        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={1} aria-valuemax={BEATS.length} aria-valuenow={step + 1}
          aria-label={tr('coach_onboarding.progress', 'Getting started')}>
          <div className="h-full rounded-full bg-emerald-600 transition-[width] duration-500" style={{ width: `${((step + 1) / BEATS.length) * 100}%` }} />
        </div>
        {asking && beat !== 'name' ? <button type="button" onClick={skip} className="text-sm font-semibold text-muted-foreground hover:text-foreground">{tr('coach_onboarding.skip', 'Skip')}</button> : null}
      </div>

      {bigCoach ? <div className="flex flex-1 flex-col items-center justify-center gap-8 py-6">
        <CoachBubble big>{line}</CoachBubble>
        <CoachSpot emote="hello" size={176} halo />
        {nameOptions.length ? <NameChoices names={nameOptions.map((option) => ({ name: option, onPick: () => answer({ name: option }, option) }))} dimmed={Boolean(typed.trim())} /> : null}
      </div> : <>
        {echo ? <p className="ml-auto max-w-[80%] rounded-full bg-[var(--org-primary-color)]/10 px-3.5 py-1.5 text-sm font-semibold text-[var(--org-primary-color)]">{echo}</p> : null}
        <div className="flex items-start gap-3">
          <CoachSpot emote={beat === 'name' ? 'hello' : beat === 'thinking' ? 'thinking' : beat === 'plan' ? 'cheer' : why ? 'curious' : 'talk'} size={56} />
          <CoachBubble>{line}</CoachBubble>
        </div>
        {beat === 'name' && nameOptions.length ? <NameChoices start names={nameOptions.map((option) => ({ name: option, onPick: () => answer({ name: option }, option) }))} dimmed={Boolean(typed.trim())} /> : null}
      </>}

      {beat === 'phase' && choices ? <OptionList dimmed={Boolean(typed.trim())} options={choices.phases.map((phase) => ({
        key: phase.key, icon: PHASE_ICONS[phase.key], label: phase.detail ? tr('coach_onboarding.phase_with_detail', '{{label}}, at school or home', { label: phase.label }) : phase.label,
        onPick: () => answer({ phase: phase.key, phase_text: null }, phase.label),
      }))} /> : null}

      {beat === 'goal' ? <>
        <OptionList dimmed={Boolean(typed.trim())} options={goalChoices.map((goal) => ({ key: goal.key, icon: Compass, label: goal.label, onPick: () => answer({ goal: goal.key, goal_text: null }, goal.label) }))} />
        <div className="flex flex-wrap gap-2">
          <Chip onClick={() => answer({ goal: 'not_sure', goal_text: null }, tr('coach_onboarding.not_sure', 'Not sure yet'))}>{tr('coach_onboarding.not_sure', 'Not sure yet')}</Chip>
          {!why ? <Chip onClick={() => setWhy(true)}>{tr('coach_onboarding.why_asking', 'Why are you asking?')}</Chip> : null}
        </div>
      </> : null}

      {beat === 'thinking' ? <div className="grid gap-3 rounded-3xl border-2 border-border bg-card p-5" aria-busy="true">
        <span className="h-5 w-1/2 animate-pulse rounded-full bg-muted" />
        <span className="h-4 w-full animate-pulse rounded-full bg-muted" />
        <span className="h-4 w-4/5 animate-pulse rounded-full bg-muted" />
      </div> : null}

      {beat === 'plan' && result ? <>
        <PlanCard result={result} />
        {others ? <OptionList options={goalChoices.filter((goal) => goal.key !== answers.goal).map((goal) => ({
          key: goal.key, icon: Compass, label: goal.label, onPick: () => { setOthers(false); const merged = { ...answers, goal: goal.key, goal_text: null }; setAnswers(merged); setSaid({ ...said, goal: goal.label }); void think(merged) },
        }))} /> : <div className="flex flex-col items-start gap-2">
          <Chip onClick={() => { setResult(null); setBeat('phase') }}>{tr('coach_onboarding.change', 'Change something')}</Chip>
          {phaseKey ? <Chip onClick={() => setOthers(true)}>{tr('coach_onboarding.other_plans', 'Show me other plans')}</Chip> : null}
        </div>}
      </> : null}

      {/* Stays in view on a short phone screen, so the answer box and Let’s go never sit below the fold. */}
      <div className="sticky bottom-0 -mx-5 mt-auto bg-background px-5 pb-6 pt-4">
        {asking ? <form className="flex h-14 items-center gap-2 rounded-full border-2 border-border bg-card pl-5 pr-1.5 focus-within:border-[var(--org-primary-color)]"
          onSubmit={(event) => { event.preventDefault(); submitTyped() }}>
          <input key={beat} value={typed} onChange={(event) => setTyped(event.target.value)} onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} maxLength={beat === 'goal' ? 200 : beat === 'name' ? 80 : 120}
            placeholder={beat === 'name' ? (accountName || tr('coach_onboarding.name_placeholder', 'Your name')) : beat === 'phase' ? tr('coach_onboarding.phase_typed', 'Something else? Type it') : tr('coach_onboarding.goal_typed', 'Or type your own')}
            aria-label={beat === 'name' ? tr('coach_onboarding.name_label', 'What should Coach call you?') : beat === 'phase' ? tr('coach_onboarding.phase_label', 'Where you are in life') : tr('coach_onboarding.goal_label', 'Your goal')}
            className="h-full min-w-0 flex-1 bg-transparent text-base font-medium outline-none placeholder:text-muted-foreground" />
          <button type="submit" disabled={beat !== 'name' && !typed.trim()} aria-label={tr('coach_onboarding.send', 'Send')}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--org-primary-color)] text-[var(--org-on-primary-color,white)] disabled:opacity-40"><Send size={18} aria-hidden="true" /></button>
        </form> : null}
        {beat === 'plan' ? <Button variant="brand" size="lg" className="h-14 w-full text-base font-extrabold uppercase tracking-wide" disabled={busy} onClick={() => void finish()}>
          {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}{tr('coach_onboarding.go', 'Let’s go')}</Button> : null}
      </div>
    </div>
  </div>
}

function CoachBubble({ children, big = false }: { children: React.ReactNode; big?: boolean }) {
  return <p role="status" aria-live="polite" className={cn('rounded-3xl border-2 border-border bg-card font-bold leading-snug text-foreground', big ? 'w-full px-5 py-4 text-xl' : 'flex-1 px-4 py-3 text-lg')}>{children}</p>
}

function NameChoices({ names, dimmed, start = false }: { names: Array<{ name: string; onPick: () => void }>; dimmed: boolean; start?: boolean }) {
  return <div className={cn('flex flex-wrap gap-2 transition-opacity', start ? 'justify-start' : 'justify-center', dimmed && 'opacity-50')} role="group" aria-label={tr('coach_onboarding.name_choices', 'Names on your account')}>
    {names.map(({ name, onPick }) => <Chip key={name} onClick={onPick}>{name}</Chip>)}
  </div>
}

function Chip({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="inline-flex items-center gap-1.5 rounded-full border-2 border-border bg-card px-3.5 py-2 text-sm font-semibold hover:border-[var(--org-primary-color)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--org-primary-color)]">
    <Sparkles size={14} className="text-[var(--org-primary-color)]" aria-hidden="true" />{children}</button>
}

function OptionList({ options, dimmed = false }: { options: Array<{ key: string; label: string; icon?: React.ComponentType<{ size?: number; 'aria-hidden'?: boolean }>; onPick: () => void }>; dimmed?: boolean }) {
  return <ul className={cn('grid gap-3 transition-opacity', dimmed && 'opacity-50')}>
    {options.map(({ key, label, icon: Icon, onPick }) => <li key={key}>
      <button type="button" onClick={onPick} className="flex min-h-16 w-full items-center gap-4 rounded-2xl border-2 border-border bg-card px-4 py-3 text-left text-base font-semibold shadow-[0_3px_0_hsl(var(--border))] hover:border-[var(--org-primary-color)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--org-primary-color)] active:translate-y-[2px] active:shadow-none">
        {Icon ? <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--org-primary-color)]/10 text-[var(--org-primary-color)]"><Icon size={18} aria-hidden={true} /></span> : null}
        <span>{label}</span>
      </button>
    </li>)}
  </ul>
}

function PlanCard({ result }: { result: CoachOnboardingResult }) {
  const preview = result.plan_preview
  const eyebrow = preview ? tr('coach_onboarding.plan_eyebrow', '{{phase}} · Starter plan', { phase: result.phase_title }) : tr('coach_onboarding.phase_eyebrow', 'Your first phase')
  return <div className="overflow-hidden rounded-3xl border-2 border-border bg-card shadow-[0_4px_0_hsl(var(--border))]">
    <div className="bg-[var(--org-primary-color)] px-5 py-4 text-[var(--org-on-primary-color,white)]">
      <p className="text-xs font-extrabold uppercase tracking-wider opacity-90">{eyebrow}</p>
      <p className="mt-1 text-2xl font-extrabold">{preview ? (result.goal_title || preview.title) : result.phase_title}</p>
    </div>
    {preview ? <div className="grid gap-3 px-5 py-4">
      <p className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">{tr('coach_onboarding.stage', 'Stage 1 · {{title}}', { title: preview.stage.title })}</p>
      <ul className="grid gap-3">{preview.stage.steps.map((step, index) => <li key={index} className="flex items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--org-primary-color)]/10 text-[var(--org-primary-color)]"><Sparkles size={16} aria-hidden="true" /></span>
        <span className="font-semibold">{step.title}</span></li>)}</ul>
      {preview.more_stages ? <p className="text-sm text-muted-foreground">{preview.more_stages === 1 ? tr('coach_onboarding.one_more_stage', '+ 1 more stage') : tr('coach_onboarding.more_stages', '+ {{count}} more stages', { count: preview.more_stages })}</p> : null}
    </div> : <p className="px-5 py-4 text-muted-foreground">{tr('coach_onboarding.phase_body', 'Add goals to it from your phase page.')}</p>}
  </div>
}
