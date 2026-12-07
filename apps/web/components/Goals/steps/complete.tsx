'use client'

import React from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { ArrowRight, Award, ChevronLeft, ChevronRight, CircleCheckBig, FolderOpen, Route, Sparkles, Sun, TriangleAlert } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@components/ui/dialog'
import { Button } from '@components/ui/button'
import { Input } from '@components/ui/input'
import { Label } from '@components/ui/label'
import { BadgeMedal } from '@components/Badges/BadgeMedal'
import { getUriWithOrg, routePaths } from '@services/config/config'
import { templateKeys, templatesApi, type CompletePlanChoice } from '@services/goals/templates'
import type { CompleteConfig, CompleteKind, PhaseTarget, PortfolioPart, Step } from '@services/goals/types'
import type { ConfigPanelProps, StepCardProps, StepDefinition } from './registry'
import { CardNote, FinishControls, StepIntro } from './shared'
import { PORTFOLIO_PARTS } from './portfolio'
import { KeptFromBefore } from './step'
import { completeTitle, isCounted, isPicked, PHASE_CHOICES, planProgress, planTakes, PORTFOLIO_CHOICES, startWords } from './completeWords'
import { cn } from '@/lib/utils'

import { tr } from '@/lib/tr'

// A Complete… step (PB-32): done somewhere else in the app, and finished on its own when the app sees it done.

/** What finishes a phase step, said as what to do (DEV-331), matching the progress line under it. */
const phaseDoneWhen = (target: PhaseTarget, count: number) => {
  if (target === 'resources') return count === 1 ? tr('goals.complete.when_save_one_resource', 'Done when you save 1 resource to this phase') : tr('goals.complete.when_save_resources', 'Done when you save {{count}} resources to this phase', { count })
  if (target === 'next_phase') return tr('goals.complete.when_next_phase', 'Done when you add your next phase to your roadmap')
  return tr('goals.complete.when_budget', 'Done when you set up this phase’s budget')
}

/** What finishes the step, in a sentence. */
export function completeLine(step: Step<'complete'>): string {
  const config = step.config
  if (config.kind === 'plan') {
    const plan = step.reference
    const name = plan?.title || tr('goals.complete.another_plan', 'another plan')
    return plan?.badge ? tr('goals.complete.when_plan_badge', 'Done when you finish {{name}} and earn its badge', { name }) : tr('goals.complete.when_plan', 'Done when you finish {{name}}', { name })
  }
  if (config.kind === 'portfolio' && config.part) {
    const words = PORTFOLIO_PARTS[config.part]
    const count = config.count || 1
    return tr('goals.complete.when_portfolio', 'Done when your portfolio has {{count}} {{what}}', { count, what: count === 1 ? words.one : words.many })
  }
  return phaseDoneWhen(config.target || 'budget', Math.max(1, config.count || 1))
}

/** Where a phase step is done (PN-75): the phase's budget, its suggestions to save, or the roadmap for the next phase. */
export function phaseHref(target: PhaseTarget, phaseId: string): string {
  if (target === 'budget') return routePaths.org.phaseBudget(phaseId)
  if (target === 'resources') return routePaths.org.phaseSuggestions(phaseId)
  // The map, not plain /plans: that opens the current phase, where no next phase can be added.
  return routePaths.org.planMap(phaseId)
}

const GO_THERE = () => ({
  budget: tr('goals.complete.go_budget', 'Set up the budget'),
  resources: tr('goals.complete.go_resources', 'Find things to save'),
  next_phase: tr('goals.complete.go_next_phase', 'Open your roadmap'),
})

/** How far along a phase step is (PB-37), such as "1 of 2 saved to Senior year". */
export function phaseProgress(step: Step<'complete'>): string | null {
  const ref = step.reference
  if (step.config.kind !== 'phase' || !ref) return null
  if (!ref.phase_id) return tr('goals.complete.no_phase', 'Start your roadmap first: this step counts what you add to a phase.')
  if (ref.target !== 'resources') return null
  return tr('goals.complete.saved_so_far', '{{have}} of {{needed}} saved to {{phase}}', { have: ref.have || 0, needed: ref.needed || 1, phase: ref.phase_title || tr('goals.complete.this_phase', 'this phase') })
}

function CompleteCard(props: StepCardProps<'complete'>) {
  const { step, orgslug, actions, canWork } = props
  const isPlan = step.config.kind === 'plan'
  const done = step.status === 'completed'
  const target = step.config.kind === 'phase' ? step.config.target : null
  const phaseId = step.reference?.phase_id
  const progress = done ? null : phaseProgress(step) || portfolioProgress(step)
  const where = done ? null : placeOf(step, orgslug)
  // Ask Coach, worded for getting going, beside the button to the place it's done (PB-44).
  const ask = actions.ask && !done && canWork ? <Button type="button" variant="ghost" onClick={actions.ask} className="h-10 rounded-xl px-3 font-bold text-muted-foreground hover:bg-muted hover:text-foreground"><Sparkles size={15} aria-hidden="true" />{tr('goals.complete.ask_coach', 'Ask Coach how to start')}</Button> : null
  const quiet = { ...props, actions: { ...actions, ask: undefined } }
  if (isPlan) return <div className="flex flex-col gap-3">
    <StepIntro step={step} />
    <PlanBody {...props} />
    <div className="flex flex-wrap items-center gap-x-2 gap-y-2">{ask}</div>
    <KeptFromBefore step={step} />
    <FinishControls {...quiet} finishesItself />
  </div>
  return <div className="flex flex-col gap-3">
    <StepIntro step={step} />
    <div className="flex items-center gap-3">
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-muted text-[var(--plan-accent)]"><CircleCheckBig size={22} /></span>
      <div className="min-w-0">
        <CardNote>{done ? tr('goals.complete.done', 'Done') : completeLine(step)}</CardNote>
        {progress ? <CardNote>{progress}</CardNote> : null}
      </div>
    </div>
    {where || ask ? <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
      {where && canWork ? <Button asChild variant="plan"><Link href={where.href}>{where.label}<ArrowRight size={15} aria-hidden="true" /></Link></Button> : null}
      {ask}
    </div> : null}
    {target && !done && !phaseId ? <CardNote>{tr('goals.complete.no_phase_yet', 'This counts what you add to a phase on your roadmap.')}</CardNote> : null}
    <KeptFromBefore step={step} />
    <FinishControls {...quiet} finishesItself />
  </div>
}

/** How many portfolio items count so far (PB-37), such as "1 of 2 added". */
function portfolioProgress(step: Step<'complete'>): string | null {
  const ref = step.reference
  if (step.config.kind !== 'portfolio' || !ref || ref.needed == null) return null
  return tr('goals.complete.added_so_far', '{{have}} of {{needed}} added', { have: Math.min(ref.have || 0, ref.needed), needed: ref.needed })
}

/** Where the learner does it (PB-37, PB-44): the part of the portfolio, or of the phase. */
function placeOf(step: Step<'complete'>, orgslug: string): { href: string; label: string } | null {
  const config = step.config
  if (config.kind === 'portfolio') {
    const path = config.part === 'timeline' ? routePaths.org.portfolioTimeline() : config.part === 'projects' ? routePaths.org.portfolioProjects()
      : config.part === 'results' ? routePaths.org.portfolioResults() : routePaths.org.portfolio()
    const label = config.part === 'timeline' ? tr('goals.complete.go_timeline', 'Open your timeline') : config.part === 'projects' ? tr('goals.complete.go_projects', 'Open your projects')
      : config.part === 'results' ? tr('goals.complete.go_results', 'Open What I’m like') : tr('goals.complete.go_portfolio', 'Open your portfolio')
    return { href: getUriWithOrg(orgslug, path), label }
  }
  if (config.kind === 'phase' && config.target) {
    const phaseId = step.reference?.phase_id
    return { href: getUriWithOrg(orgslug, phaseId ? phaseHref(config.target, phaseId) : routePaths.org.planMap()), label: phaseId ? GO_THERE()[config.target] : tr('goals.complete.go_roadmap', 'Open your roadmap') }
  }
  return null
}

/**
 * A Complete… step on another plan: what it takes and Get started before it's begun (PB-35), a confirm that says it
 * goes in their phase as its own goal (PB-36), then that goal's progress and Keep going (PB-37).
 */
function PlanBody({ step, orgslug, actions, canWork }: StepCardProps<'complete'>) {
  const [confirming, setConfirming] = React.useState(false)
  const ref = step.reference
  const done = step.status === 'completed'
  const name = ref?.title || tr('goals.complete.another_plan', 'another plan')
  const badge = ref?.badge
  const going = planProgress(step)
  const mark = badge ? <BadgeMedal badge={badge} size={48} /> : <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-muted text-[var(--plan-accent)]"><Award size={22} /></span>
  if (done) return <div className="flex flex-col gap-2">
    <div className="flex items-center gap-3">{mark}<div className="min-w-0"><p className="truncate font-bold">{badge?.name || name}</p><CardNote>{tr('goals.complete.done', 'Done')}</CardNote></div></div>
    {ref?.template_uuid ? <Link href={getUriWithOrg(orgslug, routePaths.org.discoverPlan(ref.template_uuid))} className="inline-flex items-center gap-1 self-start text-sm font-bold hover:underline">{tr('goals.complete.see_the_plan', 'See the plan')}<ChevronRight size={15} aria-hidden="true" /></Link> : null}
  </div>
  if (going && ref?.goal) return <div className="flex flex-col gap-2.5">
    <CardNote>{tr('goals.complete.in_your_phase', 'In your phase as its own goal')}</CardNote>
    <div className="flex items-center justify-between gap-3 text-sm"><span className="min-w-0 truncate font-semibold">{going.stage}</span><span className="shrink-0 text-muted-foreground">{going.steps}</span></div>
    <div role="progressbar" aria-label={tr('goals.complete.how_far', 'How far along it is')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(going.fraction * 100)} className="h-2 overflow-hidden rounded-full bg-muted">
      <span className="block h-full rounded-full bg-[var(--plan-accent)]" style={{ width: `${Math.round(going.fraction * 100)}%` }} />
    </div>
    <Button asChild variant="surface" className="self-stretch"><Link href={getUriWithOrg(orgslug, routePaths.org.plan(ref.goal.goal_uuid))}>{tr('goals.complete.keep_going', 'Keep going')}<ArrowRight size={15} aria-hidden="true" /></Link></Button>
  </div>
  const takes = planTakes(ref)
  return <div className="flex flex-col gap-3">
    <div className="flex items-center gap-3">{mark}<div className="min-w-0">
      <p className="truncate font-bold">{name}</p>
      <CardNote>{[tr('goals.complete.its_own_plan', 'A plan of its own'), ref?.offered_by].filter(Boolean).join(' · ')}</CardNote>
    </div></div>
    <p className="text-sm leading-6 text-foreground/80">{completeLine(step)}{takes ? `. ${takes.charAt(0).toUpperCase()}${takes.slice(1)}.` : '.'}</p>
    {canWork && ref?.can_start && actions.startPlan ? <Button type="button" variant="plan" className="self-stretch" disabled={actions.busy} onClick={() => setConfirming(true)}>{tr('goals.complete.get_started', 'Get started')}</Button>
      : ref?.template_uuid ? <Button asChild variant="surface" className="self-start"><Link href={getUriWithOrg(orgslug, routePaths.org.discoverPlan(ref.template_uuid))}>{tr('goals.linked.see_the_plan', 'See the plan')}</Link></Button> : null}
    <Dialog open={confirming} onOpenChange={setConfirming}>
      <DialogContent className="max-w-[440px] gap-4 rounded-[22px]">
        <div className="flex items-center gap-3">{mark}<div className="min-w-0">
          <DialogTitle className="truncate text-lg font-bold">{name}</DialogTitle>
          <p className="text-xs text-muted-foreground">{[ref?.offered_by, badge ? tr('goals.complete.earns_a_badge', 'earns a badge') : ''].filter(Boolean).join(' · ')}</p>
        </div></div>
        <DialogDescription className="text-sm leading-6 text-foreground/80">{startWords(ref?.phase_title, Boolean(badge))}</DialogDescription>
        {ref?.stages?.length ? <ol className="flex flex-col gap-1.5 rounded-xl bg-muted px-3.5 py-3 text-sm">
          {ref.stages.map((stage, index) => <li key={index}>{index + 1} {stage.title} · {stage.steps === 1 ? tr('goals.complete.one_step', '1 step') : tr('goals.complete.n_steps', '{{count}} steps', { count: stage.steps })}</li>)}
        </ol> : null}
        <Button type="button" variant="plan" disabled={actions.busy} onClick={async () => { if (await actions.startPlan?.()) setConfirming(false) }}>{tr('goals.complete.add_to_phase', 'Add to my phase')}</Button>
        <Button type="button" variant="ghost" onClick={() => setConfirming(false)}>{tr('goals.complete.not_now', 'Not now')}</Button>
      </DialogContent>
    </Dialog>
  </div>
}

type Pick = 'kind' | 'item' | 'details'
const KINDS = (): Array<{ key: CompleteKind; label: string; hint: string; icon: React.ElementType }> => [
  { key: 'portfolio', label: tr('goals.complete.kind_portfolio', 'Portfolio'), hint: tr('goals.complete.kind_portfolio_hint', 'Experiences, projects, What I’m like'), icon: FolderOpen },
  { key: 'phase', label: tr('goals.complete.kind_phase', 'This phase'), hint: tr('goals.complete.kind_phase_hint', 'Budget, saved resources, the next phase'), icon: Sun },
  { key: 'plan', label: tr('goals.complete.kind_plan', 'Another plan'), hint: tr('goals.complete.kind_plan_hint', 'A plan learners can find in Discover'), icon: Route },
]
const KIND_LABEL = (kind: CompleteKind) => KINDS().find((item) => item.key === kind)?.label || ''

const rowClass = 'flex w-full items-center gap-3 rounded-[14px] border border-border bg-card px-3.5 py-3 text-left transition-colors hover:border-[var(--plan-accent,hsl(var(--brand)))] hover:bg-muted/40'

/**
 * Builds a Complete… step (PB-32): first what kind (Portfolio, This phase, Another plan), then what can be completed
 * there, then that item's details: how many and whether only new ones count (PB-39), and a note for Coach (PB-44).
 */
function CompleteConfigPanel({ config, onChange, orgId, token, templateUuid, suggestTitle }: ConfigPanelProps<'complete'>) {
  const [stage, setStage] = React.useState<Pick>(() => isPicked(config) ? 'details' : 'kind')
  const [kind, setKind] = React.useState<CompleteKind>(config.kind)
  const [query, setQuery] = React.useState('')
  const wantsPlans = Boolean(token && orgId) && (kind === 'plan' || config.kind === 'plan')
  const { data: plans = [], isLoading } = useSWR(wantsPlans ? templateKeys.completePlans(orgId as number, templateUuid) : null, () => templatesApi.completePlans(orgId as number, templateUuid, token), { revalidateOnFocus: false })
  const chosenPlan = plans.find((plan) => plan.template_uuid === config.template_uuid)
  // The title is offered before the change, so both land together.
  const change = (next: CompleteConfig, plan?: CompletePlanChoice | null) => {
    const title = completeTitle(next, plan ? { title: plan.title, badge: plan.badge } : null)
    const before = completeTitle(config, chosenPlan ? { title: chosenPlan.title, badge: chosenPlan.badge } : null)
    if (title) suggestTitle?.(title, before)
    onChange(next)
  }
  const pick = (next: CompleteConfig, plan?: CompletePlanChoice) => { change(next, plan); setStage('details') }
  const setCount = (count: number) => change({ ...config, count }, chosenPlan)

  if (stage === 'kind') return <div className="flex flex-col gap-2">
    <p className="text-[13px] text-muted-foreground">{tr('goals.complete.kind_intro', 'Learners do this somewhere else in the app. The app checks it, and the step finishes on its own.')}</p>
    {KINDS().map((item) => { const Icon = item.icon; return <button key={item.key} type="button" onClick={() => { setKind(item.key); setStage('item') }} className={rowClass}>
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-muted text-[var(--plan-accent,hsl(var(--brand)))]"><Icon size={18} aria-hidden="true" /></span>
      <span className="min-w-0 flex-1"><b className="block text-sm">{item.label}</b><span className="block text-xs text-muted-foreground">{item.hint}</span></span>
      <ChevronRight size={16} aria-hidden="true" className="text-muted-foreground" />
    </button> })}
  </div>

  const back = <button type="button" onClick={() => setStage(stage === 'details' ? 'item' : 'kind')} className="inline-flex items-center gap-1 self-start text-xs font-bold text-muted-foreground hover:text-foreground"><ChevronLeft size={14} aria-hidden="true" />{tr('goals.complete.complete_kind', 'Complete… › {{kind}}', { kind: KIND_LABEL(stage === 'details' ? config.kind : kind) })}</button>

  if (stage === 'item') {
    if (kind === 'plan') {
      const shown = plans.filter((plan) => !query.trim() || plan.title.toLowerCase().includes(query.trim().toLowerCase()))
      return <div className="flex flex-col gap-2">
        {back}
        <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={tr('goals.complete.search_plans', 'Search plans')} aria-label={tr('goals.complete.search_plans', 'Search plans')} />
        <span className="text-[11.5px] font-extrabold uppercase tracking-[.06em] text-muted-foreground">{tr('goals.complete.findable', 'Plans learners can find in Discover')}</span>
        {isLoading ? <CardNote>{tr('goals.linked.loading_plans', 'Loading plans…')}</CardNote> : shown.length ? shown.map((plan) => <button key={plan.template_uuid} type="button" aria-pressed={plan.template_uuid === config.template_uuid}
          onClick={() => pick({ ...config, kind: 'plan', template_uuid: plan.template_uuid, part: null, target: null, count: 1, only_new: false }, plan)} className={cn(rowClass, plan.template_uuid === config.template_uuid && 'border-[var(--plan-accent,hsl(var(--brand)))]')}>
          <span className="min-w-0 flex-1"><b className="block truncate text-sm">{plan.title}</b>
            <span className="block text-xs text-muted-foreground">{[plan.offered_by, plan.stages === 1 ? '1 stage' : `${plan.stages} stages`, plan.badge ? tr('goals.complete.earns_a_badge', 'earns a badge') : ''].filter(Boolean).join(' · ')}</span></span>
          {plan.badge ? <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-bold"><Award size={12} aria-hidden="true" />{tr('goals.complete.badge', 'Badge')}</span> : null}
        </button>) : <CardNote>{query ? tr('goals.complete.no_match', 'No plans match.') : tr('goals.complete.none_findable', 'No plans are open to learners in Discover yet.')}</CardNote>}
        <p className="text-xs text-muted-foreground">{tr('goals.complete.not_listed', 'Plans only staff can see, or only on invite, aren’t listed: learners couldn’t start them on their own.')}</p>
      </div>
    }
    const choices = kind === 'portfolio' ? PORTFOLIO_CHOICES : PHASE_CHOICES
    return <div className="flex flex-col gap-2">
      {back}
      {choices.map((choice) => <button key={choice.key} type="button" onClick={() => pick(kind === 'portfolio'
        ? { kind, part: choice.key as PortfolioPart, target: null, template_uuid: null, count: config.kind === kind ? config.count || 1 : 1, only_new: false }
        : { kind, target: choice.key as PhaseTarget, part: null, template_uuid: null, count: config.kind === kind ? config.count || 1 : 1, only_new: false })} className={rowClass}>
        <span className="min-w-0 flex-1"><b className="block text-sm">{choice.label}</b><span className="block text-xs text-muted-foreground">{choice.hint}</span></span>
        <ChevronRight size={16} aria-hidden="true" className="text-muted-foreground" />
      </button>)}
    </div>
  }

  // The details of what was picked.
  const portfolioChoice = PORTFOLIO_CHOICES.find((item) => item.key === config.part)
  const phaseChoice = PHASE_CHOICES.find((item) => item.key === config.target)
  const counted = isCounted(config)
  const hidden = config.kind === 'plan' && !isLoading && !!config.template_uuid && !chosenPlan
  return <div className="flex flex-col gap-3">
    {back}
    <div className="flex items-center gap-3 rounded-[14px] border border-border bg-muted/40 px-3.5 py-3">
      <span className="min-w-0 flex-1">
        <b className="block truncate text-sm">{config.kind === 'plan' ? chosenPlan?.title || tr('goals.linked.another_organization_s_plan', 'A plan learners can’t find') : (portfolioChoice || phaseChoice)?.label || PORTFOLIO_PARTS[config.part as PortfolioPart]?.hint}</b>
        <span className="block text-xs text-muted-foreground">{config.kind === 'plan' ? [chosenPlan?.offered_by, planTakes(chosenPlan), chosenPlan?.badge ? tr('goals.complete.earns_a_badge', 'earns a badge') : ''].filter(Boolean).join(' · ') : (portfolioChoice || phaseChoice)?.hint}</span>
      </span>
      <button type="button" onClick={() => { setKind(config.kind); setStage('item') }} className="rounded-full border border-border px-3 py-1 text-xs font-bold hover:bg-muted">{tr('goals.complete.change', 'Change')}</button>
    </div>
    {hidden ? <p role="status" className="flex items-start gap-2 rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-800 dark:bg-red-500/10 dark:text-red-300"><TriangleAlert size={14} className="mt-px shrink-0" aria-hidden="true" />{tr('goals.complete.plan_left_discover', 'Learners can’t find or start this plan in Discover any more. Pick another, or open it up again. Learners who already started it keep going.')}</p> : null}
    {config.kind === 'plan' ? <ul className="flex list-disc flex-col gap-1 rounded-xl bg-muted px-6 py-3 text-xs leading-5 text-foreground/80">
      <li>{tr('goals.complete.plan_rule_start', 'Learners see what it takes and Get started. Starting adds the plan to their current phase as its own goal.')}</li>
      <li>{tr('goals.complete.plan_rule_progress', 'While it runs, this step shows that goal’s progress and opens it.')}</li>
      <li>{tr('goals.complete.plan_rule_finish', 'The step finishes on its own when they finish the plan (and earn the badge, if it has one). Learners who already finished it get the step done.')}</li>
    </ul> : null}
    {counted ? <div className="flex flex-col gap-2">
      <label className="flex items-center gap-2 text-[13px] font-bold">{tr('goals.complete.at_least', 'At least')}
        <Input type="number" min={1} max={50} className="h-8 w-16 text-center" value={config.count || 1} aria-label={tr('goals.complete.how_many', 'How many')}
          onChange={(event) => setCount(Math.max(1, Math.min(50, Number(event.target.value) || 1)))} />
      </label>
      <label className="flex cursor-pointer items-center gap-2 text-[13px]">
        <input type="checkbox" checked={Boolean(config.only_new)} onChange={(event) => onChange({ ...config, only_new: event.target.checked })} className="h-4 w-4 accent-[hsl(var(--brand))]" />
        {tr('goals.complete.only_new', 'Count only ones added after this step opens')}
      </label>
    </div> : null}
    <div className="flex flex-col gap-1">
      <Label htmlFor="complete-coach-note">{tr('goals.complete.coach_note', 'What Coach should help with (optional)')}</Label>
      <textarea id="complete-coach-note" rows={2} maxLength={600} value={config.coach_note || ''} onChange={(event) => onChange({ ...config, coach_note: event.target.value })}
        placeholder={tr('goals.complete.coach_note_hint', 'e.g. Help them think of jobs, teams and volunteering that count')} className="w-full rounded-[10px] border border-border bg-background px-2.5 py-2 text-[13px] outline-none focus:border-brand" />
    </div>
  </div>
}

export const complete: StepDefinition<'complete'> = {
  type: 'complete',
  get label() { return tr('goals.complete.label', 'Complete…') },
  color: '#A47100',
  get hint() { return tr('goals.complete.hint', 'Finishes on its own: another plan, portfolio items or part of this phase.') },
  get example() { return tr('goals.complete.example', 'Finish Workplace Ready') },
  icon: CircleCheckBig,
  CardBody: CompleteCard,
  ConfigPanel: CompleteConfigPanel,
  defaultConfig: () => ({ kind: 'plan', template_uuid: '', count: 1, only_new: false, coach_note: '' }),
  configProblem: (config) => config.kind === 'plan' && !config.template_uuid ? tr('goals.complete.pick_something', 'Pick what learners complete')
    : config.kind === 'portfolio' && !config.part ? tr('goals.complete.pick_part', 'Pick what to add to the portfolio')
      : config.kind === 'phase' && !config.target ? tr('goals.complete.pick_target', 'Pick what to finish in this phase') : null,
  finishesItself: true,
}
