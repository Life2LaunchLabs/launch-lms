'use client'

import React from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { Award, CircleCheckBig } from 'lucide-react'
import { Button } from '@components/ui/button'
import { Input } from '@components/ui/input'
import { Label } from '@components/ui/label'
import { BadgeMedal } from '@components/Badges/BadgeMedal'
import { getUriWithOrg, routePaths } from '@services/config/config'
import { templateKeys, templatesApi } from '@services/goals/templates'
import type { CompleteConfig, CompleteKind, PhaseTarget, PortfolioPart, Step } from '@services/goals/types'
import type { ConfigPanelProps, StepCardProps, StepDefinition } from './registry'
import { CardNote, FinishControls, StepIntro } from './shared'
import { PORTFOLIO_PARTS } from './portfolio'
import { KeptFromBefore } from './step'

import { tr } from '@/lib/tr'

// A Complete… step (PB-32): done somewhere else in the app, and finished on its own when the app sees it done.

const TARGETS = () => ({
  budget: tr('goals.complete.budget', 'the budget'),
  resources: tr('goals.complete.resources', 'the resources'),
  next_phase: tr('goals.complete.next_phase', 'the plan for the next phase'),
})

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
  return tr('goals.complete.when_phase', 'Done when you finish {{what}}', { what: TARGETS()[config.target || 'budget'] })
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
  const { step, orgslug } = props
  const plan = step.config.kind === 'plan' ? step.reference : null
  const done = step.status === 'completed'
  const target = step.config.kind === 'phase' ? step.config.target : null
  const phaseId = step.reference?.phase_id
  const progress = done ? null : phaseProgress(step)
  return <div className="flex flex-col gap-3">
    <StepIntro step={step} />
    <div className="flex items-center gap-3">
      {plan?.badge ? <BadgeMedal badge={plan.badge} size={48} /> : <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-muted text-[var(--plan-accent)]">{plan ? <Award size={22} /> : <CircleCheckBig size={22} />}</span>}
      <div className="min-w-0">
        {plan ? <p className="truncate font-bold">{plan.badge?.name || plan.title}</p> : null}
        <CardNote>{done ? tr('goals.complete.done', 'Done') : completeLine(step)}</CardNote>
        {progress ? <CardNote>{progress}</CardNote> : null}
      </div>
    </div>
    {target && !done ? <Button asChild variant="surface" className="self-start"><Link href={getUriWithOrg(orgslug, phaseId ? phaseHref(target, phaseId) : routePaths.org.planMap())}>{phaseId ? GO_THERE()[target] : tr('goals.complete.go_roadmap', 'Open your roadmap')}</Link></Button> : null}
    {plan?.template_uuid && !done ? <Button asChild variant="surface" className="self-start"><Link href={getUriWithOrg(orgslug, routePaths.org.discoverPlan(plan.template_uuid))}>{tr('goals.linked.see_the_plan', 'See the plan')}</Link></Button> : null}
    <KeptFromBefore step={step} />
    <FinishControls {...props} finishesItself />
  </div>
}

const KINDS = (): Array<[CompleteKind, string]> => [
  ['plan', tr('goals.complete.kind_plan', 'Another plan')],
  ['portfolio', tr('goals.complete.kind_portfolio', 'Portfolio items')],
  ['phase', tr('goals.complete.kind_phase', 'Part of this phase')],
]

/** What the step waits on: another plan (and its badge, when it has one), portfolio items, or part of the phase. */
function CompleteConfigPanel({ config, onChange, orgId, token }: ConfigPanelProps<'complete'>) {
  const { data: plans = [], isLoading } = useSWR(token && orgId && config.kind === 'plan' ? templateKeys.list(orgId) : null, () => templatesApi.list(orgId as number, token), { revalidateOnFocus: false })
  const known = plans.some((plan) => plan.template_uuid === config.template_uuid)
  const select = 'h-9 rounded-xl border-2 border-border bg-background px-2 text-sm font-semibold'
  return <div className="flex flex-col gap-3">
    <div className="flex flex-col gap-1">
      <Label htmlFor="complete-kind">{tr('goals.complete.what', 'Complete…')}</Label>
      <select id="complete-kind" value={config.kind} onChange={(event) => onChange({ kind: event.target.value as CompleteKind, count: 1 })} className={select}>
        {KINDS().map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
      </select>
    </div>
    {config.kind === 'plan' ? <div className="flex flex-col gap-1">
      <Label htmlFor="complete-plan">{tr('goals.complete.plan', 'Plan')}</Label>
      <select id="complete-plan" value={config.template_uuid || ''} disabled={isLoading} onChange={(event) => onChange({ ...config, template_uuid: event.target.value })} className={select}>
        <option value="">{isLoading ? tr('goals.linked.loading_plans', 'Loading plans…') : tr('goals.complete.choose_plan', 'Choose a plan')}</option>
        {config.template_uuid && !known && !isLoading ? <option value={config.template_uuid}>{tr('goals.linked.another_organization_s_plan', 'Another organization’s plan')}</option> : null}
        {plans.map((plan) => <option key={plan.template_uuid} value={plan.template_uuid}>{plan.title}{plan.badge ? tr('goals.complete.earns_badge', ' (earns a badge)') : ''}</option>)}
      </select>
    </div> : null}
    {config.kind === 'portfolio' ? <div className="flex flex-wrap items-end gap-2">
      <div className="flex flex-col gap-1">
        <Label htmlFor="complete-part">{tr('goals.complete.part', 'What to add')}</Label>
        <select id="complete-part" value={config.part || ''} onChange={(event) => onChange({ ...config, part: event.target.value as PortfolioPart })} className={select}>
          <option value="">{tr('goals.complete.choose_part', 'Choose')}</option>
          {(Object.keys(PORTFOLIO_PARTS) as PortfolioPart[]).map((part) => <option key={part} value={part}>{PORTFOLIO_PARTS[part].hint}</option>)}
        </select>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="complete-count">{tr('goals.complete.how_many', 'How many')}</Label>
        <Input id="complete-count" type="number" min={1} max={50} className="w-24" value={config.count || 1} onChange={(event) => onChange({ ...config, count: Math.max(1, Math.min(50, Number(event.target.value) || 1)) })} />
      </div>
    </div> : null}
    {config.kind === 'phase' ? <div className="flex flex-col gap-1">
      <Label htmlFor="complete-target">{tr('goals.complete.target', 'What to finish')}</Label>
      <select id="complete-target" value={config.target || ''} onChange={(event) => onChange({ ...config, target: event.target.value as CompleteConfig['target'] })} className={select}>
        <option value="">{tr('goals.complete.choose_part', 'Choose')}</option>
        {Object.entries(TARGETS()).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
    </div> : null}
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
  defaultConfig: () => ({ kind: 'plan', template_uuid: '', count: 1 }),
  configProblem: (config) => config.kind === 'plan' && !config.template_uuid ? tr('goals.linked.choose_a_plan', 'Pick the plan to finish')
    : config.kind === 'portfolio' && !config.part ? tr('goals.complete.pick_part', 'Pick what to add to the portfolio')
      : config.kind === 'phase' && !config.target ? tr('goals.complete.pick_target', 'Pick what to finish in this phase') : null,
  finishesItself: true,
}
