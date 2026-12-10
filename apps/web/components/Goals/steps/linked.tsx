'use client'

import React from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { Award, Check, Gauge, MessageCircle as ChatCircleText, Play, RotateCcw, Sparkles } from 'lucide-react'
import { Button } from '@components/ui/button'
import { Label } from '@components/ui/label'
import { getUriWithOrg, routePaths } from '@services/config/config'
import { templateKeys, templatesApi } from '@services/goals/templates'
import { BadgeMedal } from '@components/Badges/BadgeMedal'
import type { ConfigPanelProps, StepCardProps, StepDefinition } from './registry'
import { CardNote, Feedback, FinishControls, StepIntro } from './shared'
import { resultShort, scoreLine, triesLine } from './activityResult'
import { ResultCard } from '@components/Pages/Portfolio/v2/ResultCard'

import { tr } from '@/lib/tr'
// Activity and Badge steps finish on their own: a run, an award. Portfolio steps (./portfolio) too, on a portfolio change.

function ActivityCard(props: StepCardProps<'activity'>) {
  const { step, actions, canWork } = props
  const started = step.status !== 'not_started'
  // Handed in counts as done here: the learner can look back at it while it waits on review.
  const done = step.status === 'completed' || step.status === 'excused' || step.status === 'submitted'
  // A scored activity they didn't pass: the score, and a fresh try while tries remain (PN-62).
  const result = step.reference?.result
  const score = scoreLine(result)
  const tries = triesLine(result)
  const retry = !done && !!result && !result.passed && result.can_retry
  const outOfTries = !done && !!result && !result.passed && !result.can_retry && result.tries_left === 0
  // A built-in the learner already has a result from (PN-79): show it, and let them keep it or take it again.
  const kept = !done && canWork && !step.locked ? step.reference?.kept_result : null
  if (kept) {
    return <div className="flex flex-col gap-3" data-kept-result>
      <StepIntro step={step} />
      <p className="text-sm font-semibold text-muted-foreground">{tr('goals.linked.kept_result_intro', 'You already have a result from this. Keep it, or take it again.')}</p>
      <ResultCard as="div" result={kept.result} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button type="button" variant="plan" disabled={actions.busy || !actions.keepResult} onClick={() => void actions.keepResult?.()}><Check size={15} aria-hidden="true" />{tr('goals.linked.keep_it', 'Keep it')}</Button>
        <Button type="button" variant="surface" disabled={actions.busy} onClick={actions.openActivity}><RotateCcw size={15} aria-hidden="true" />{tr('goals.linked.take_it_again', 'Take it again')}</Button>
      </div>
    </div>
  }
  const label = done || outOfTries ? tr('goals.linked.review', 'Review') : retry ? tr('goals.linked.try_again', 'Try again') : started ? tr('goals.linked.continue', 'Continue') : tr('goals.linked.start', 'Start')
  return <div className="flex flex-col gap-3">
    <StepIntro step={step} />
    <Feedback step={step} />
    {step.reference?.page_count && !result ? <CardNote icon={Play}>{step.reference.page_count} {step.reference.page_count === 1 ? 'page' : 'pages'}{started && !done ? tr('goals.linked.round_through', ' · {{round}}% through', { round: Math.round(step.fraction * 100) }) : ''}</CardNote> : null}
    {score || tries ? <CardNote icon={Gauge}>{[score, tries].filter(Boolean).join(' · ')}</CardNote> : null}
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      {canWork && !step.locked ? <Button type="button" variant={done || outOfTries ? 'surface' : 'plan'} onClick={actions.openActivity}>{retry ? <RotateCcw size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}{label}</Button> : null}
      <FinishControls {...props} finishesItself />
    </div>
  </div>
}

/**
 * Where staff choose a coach activity (CO-6): a new activity step plays as pages, or as a script Coach runs with the
 * learner. The choice is made once, when the step is made.
 */
function ActivityConfigPanel({ config, onChange }: ConfigPanelProps<'activity'>) {
  if (config.activity_uuid) {
    return <CardNote icon={config.coach ? ChatCircleText : Play}>{config.coach ? tr('goals.linked.coach_activity_edit', 'A coach activity. Edit its script from the step in the template editor.') : tr('goals.linked.edit_the_activity_from_the', 'Edit the activity from the step in the template editor.')}</CardNote>
  }
  // A new activity, played as pages or by Coach, or one of the built-in activities (PB-31): those are added as they are, never edited here.
  const options: Array<{ key: string; icon: React.ElementType; label: string; hint: string; config: Partial<typeof config> }> = [
    { key: 'pages', icon: Play, label: tr('goals.linked.plays_as_pages', 'Pages'), hint: tr('goals.linked.plays_as_pages_hint', 'An interactive lesson or quiz, page by page'), config: { coach: null, builtin: null } },
    { key: 'coach', icon: ChatCircleText, label: tr('goals.linked.plays_as_coach', 'Coach activity'), hint: tr('goals.linked.plays_as_coach_hint', 'Coach talks it through with the learner, from a script you write'), config: { coach: true, builtin: null } },
    ...BUILTINS().map(([key, label, hint]) => ({ key, icon: Sparkles, label, hint, config: { coach: null, builtin: key } })),
  ]
  const chosen = config.builtin || (config.coach ? 'coach' : 'pages')
  return <fieldset className="flex flex-col gap-2">
    <legend className="mb-1 text-sm font-semibold">{tr('goals.linked.which_activity', 'Which activity')}</legend>
    <div role="radiogroup" className="grid gap-2 sm:grid-cols-2">
      {options.map((option) => {
        const Icon = option.icon
        const on = chosen === option.key
        return <button key={option.key} type="button" role="radio" aria-checked={on} onClick={() => onChange({ ...config, ...option.config })}
          className={`flex items-start gap-2.5 rounded-xl border-2 p-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${on ? 'border-brand bg-brand-soft' : 'border-border bg-card hover:border-brand/50'}`}>
          <Icon size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span><b className="block text-sm">{option.label}</b><span className="text-xs text-muted-foreground">{option.hint}</span></span>
        </button>
      })}
    </div>
    {config.builtin ? <CardNote icon={Play}>{tr('goals.linked.builtin_as_is', 'A built-in activity is added as it is: its pages can’t be edited in a plan.')}</CardNote> : null}
  </fieldset>
}

/** The built-in activities a plan can add (PB-31, PN-78). */
export const BUILTINS = (): Array<['interest_quiz' | 'picture_sort' | 'pathway_profiler' | 'welcome', string, string]> => [
  ['welcome', tr('goals.linked.welcome', 'Welcome'), tr('goals.linked.welcome_hint', 'Built in: the sign-up chat with Coach; already done for anyone who had it')],
  ['pathway_profiler', tr('goals.linked.pathway_profiler', 'Pathway profiler'), tr('goals.linked.pathway_profiler_hint', 'Built in: where the learner is headed after school')],
  ['interest_quiz', tr('goals.linked.interest_quiz', 'Interest quiz'), tr('goals.linked.interest_quiz_hint', 'Built in: what kinds of work the learner enjoys')],
  ['picture_sort', tr('goals.linked.picture_sort', 'Picture sort'), tr('goals.linked.picture_sort_hint', 'Built in: sort pictures of work into like and not for me')],
]

export const activity: StepDefinition<'activity'> = {
  type: 'activity',
  get label() { return tr('goals.linked.activity', 'Activity') },
  color: '#C9501E',
  get hint() { return tr('goals.linked.an_interactive_lesson_or_quiz', 'An interactive lesson or quiz played in the app.') },
  get example() { return tr('lit.linked.needs_vs_wants_sorting_game', 'Needs vs wants sorting game') },
  icon: Play,
  // After a finished try the card says how it went, not how far through the pages they got (DEV-329).
  statusLine: (step) => resultShort(step.reference?.result) ?? (step.status === 'in_progress' ? tr('goals.linked.percent_through', '{{round}}% through', { round: Math.round(step.fraction * 100) }) : null),
  CardBody: ActivityCard,
  ConfigPanel: ActivityConfigPanel,
  defaultConfig: () => ({ activity_uuid: '' }),
  finishesItself: true,
}

function BadgeCard(props: StepCardProps<'badge'>) {
  const { step, orgslug } = props
  const plan = step.reference
  return <div className="flex flex-col gap-3">
    <StepIntro step={step} />
    <div className="flex items-center gap-3">
      {plan?.badge ? <BadgeMedal badge={plan.badge} size={48} /> : <span className="grid h-12 w-12 place-items-center rounded-full bg-muted text-[var(--plan-accent)]"><Award size={22} /></span>}
      <div className="min-w-0">
        <p className="truncate font-bold">{plan?.badge?.name || plan?.title || tr('goals.linked.badge', 'Badge')}</p>
        <CardNote>{step.status === 'completed' ? tr('goals.linked.awarded', 'Awarded') : tr('goals.linked.done_when_you_earn_itvalue', 'Done when you earn it{{value}}', { value: plan?.title ? ` by finishing ${plan.title}` : '' })}</CardNote>
      </div>
    </div>
    {step.config.template_uuid && step.status !== 'completed' ? <Button asChild variant="surface" className="self-start"><Link href={getUriWithOrg(orgslug, routePaths.org.discoverPlan(step.config.template_uuid))}>{tr('goals.linked.see_the_plan', 'See the plan')}</Link></Button> : null}
    {props.staff ? <FinishControls {...props} finishesItself /> : null}
  </div>
}

/** Pick the plan whose badge counts: one of the organization's plans that earns a badge. */
function BadgeConfigPanel({ config, onChange, orgId, token }: ConfigPanelProps<'badge'>) {
  const { data: plans = [], isLoading } = useSWR(token && orgId ? templateKeys.list(orgId) : null, () => templatesApi.list(orgId as number, token), { revalidateOnFocus: false })
  const choices = plans.filter((plan) => plan.badge)
  const known = choices.some((plan) => plan.template_uuid === config.template_uuid)
  return <div className="flex flex-col gap-1">
    <Label htmlFor="step-badge">{tr('goals.linked.badge', 'Badge')}</Label>
    <select id="step-badge" value={config.template_uuid || ''} disabled={isLoading} onChange={(event) => onChange({ ...config, template_uuid: event.target.value })} className="h-9 rounded-xl border-2 border-border bg-background px-2 text-sm font-semibold">
      <option value="">{isLoading ? tr('goals.linked.loading_plans', 'Loading plans…') : tr('goals.linked.choose_a_plan_that_earns', 'Choose a plan that earns a badge')}</option>
      {config.template_uuid && !known && !isLoading ? <option value={config.template_uuid}>{tr('goals.linked.another_organization_s_plan', 'Another organization’s plan')}</option> : null}
      {choices.map((plan) => <option key={plan.template_uuid} value={plan.template_uuid}>{plan.badge?.name || plan.title}{plan.badge?.name && plan.badge.name !== plan.title ? ` (${plan.title})` : ''}</option>)}
    </select>
  </div>
}

export const badge: StepDefinition<'badge'> = {
  type: 'badge',
  get label() { return tr('goals.linked.badge', 'Badge') },
  color: '#A47100',
  get hint() { return tr('goals.linked.earning_the_badge_of_another', 'Earning the badge of another plan counts as this step.') },
  get example() { return tr('lit.linked.earn_the_workplace_ready_badge', 'Earn the Workplace Ready badge') },
  icon: Award,
  CardBody: BadgeCard,
  ConfigPanel: BadgeConfigPanel,
  defaultConfig: () => ({ template_uuid: '' }),
  finishesItself: true,
}
