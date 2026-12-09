'use client'

import React from 'react'
import { Sparkles } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useHub } from '@components/Hub/HubContext'
import { planVars } from '@components/Goals/planColors'
import { getUriWithOrg } from '@services/config/config'
import type { StepAggregate } from '@services/goals/admin'
import { goalSteps, type Goal, type Stage, type Step } from '@services/goals/types'
import { AddStageButton, AddStepButton, StageMenu, StepMenu, useGoalEditing } from '@components/Goals/edit/GoalEditing'
import { GoalChangeLine, StageChangeLine, StepChangeLine, SuggestedStageLine, SuggestedStepLine } from '@components/Goals/edit/GoalProposals'
import useGoalCoachSession from '@components/Goals/edit/useGoalCoachSession'
import { planContext } from '@services/hub/coachRooms'
import { useGoalProposals } from '@components/Goals/edit/useGoalProposals'
import { cn } from '@/lib/utils'
import { PlanStageDivider, PlanStageHeader } from '@components/Plans/parts'
import { nextStep } from './upNext'
import { shortDate } from '../path/stepText'
import { canMoveStages, FinishSection, ScheduleNotes, useMoveToStage } from './GoalStages'
import { StageFinishLine } from './StageFinish'
import type { GoalBadge } from './GoalHeader'
import { GoalStepRow, LockedBody, StepCard, stepAccess, type PathPerspective, type PathViewer } from './GoalStepRow'
import { GoalStepCard } from './GoalStepCard'
import { StepTray } from './PlanPanel'
import { NeedsYouPill } from './NeedsYou'
import OwnGoalChecklist from './OwnGoalChecklist'

import { tr } from '@/lib/tr'
type Section = { key: string; title: string; stage?: Stage; index: number; steps: Step[] }

/** The goal's stages as sections; an empty stage stays when it can be planned from here. */
function sectionsOf(goal: Goal, keepEmpty: boolean): Section[] {
  const sections: Section[] = goal.stages.map((stage, index) => ({ key: stage.stage_uuid, title: stage.title, stage, index, steps: stage.steps }))
  if (goal.unstaged_steps.length) sections.push({ key: 'loose', title: sections.length ? tr('lit.goal_path.more_steps', 'More steps') : tr('lit.goal_path.steps', 'Steps'), index: sections.length, steps: goal.unstaged_steps })
  return sections.filter((section) => section.steps.length || (keepEmpty && section.stage))
}

/**
 * A stage's date under its title: when it starts, when it started, or the span it ran once the
 * goal has moved past it; nothing for a stage not started with no date.
 */
function stageDate(goal: Goal, section: Section, place: 'past' | 'current' | 'next') {
  const stage = section.stage
  if (!stage) return ''
  const start = stage.start_date || (section.index === 0 ? goal.start_date : null)
  if (place === 'past') return start && stage.end_date ? `${shortDate(start)} – ${shortDate(stage.end_date)}` : stage.end_date ? `Until ${shortDate(stage.end_date)}` : ''
  if (place === 'current') return start ? `Started ${shortDate(start)}` : ''
  return stage.start_date ? `Starts ${shortDate(stage.start_date)}` : ''
}

type GoalPathProps = {
  goal: Goal
  color: string
  badge?: GoalBadge
  viewer: PathViewer
  perspective: PathPerspective
  selectedUuid: string
  // eslint-disable-next-line no-unused-vars
  onSelect: (stepUuid: string) => void
  /** Coach's suggestions on this goal show in place (the learner's own goal). */
  own?: boolean
  /** Where an activity step opens; by default the learner's player. */
  // eslint-disable-next-line no-unused-vars
  onOpenActivity?: (step: Step) => void
  /** Under each step, for whoever looks from outside the learner's seat: staff's notes or to-dos on it. */
  // eslint-disable-next-line no-unused-vars
  rowExtra?: (step: Step, row: { selected: boolean }) => React.ReactNode
  /** A cohort's counts per step, by step uuid. */
  aggregates?: Record<string, StepAggregate>
  /** What opens in place of a step's card, when there's something else to show there. */
  // eslint-disable-next-line no-unused-vars
  stepBody?: (step: Step) => React.ReactNode
  /**
   * The learner's goal page look (DEV-323): D-1 step cards that open a tray, each stage's divider sticking under the
   * pinned plan header (D-2), and the finish bar. Without it the path keeps its nodes and opens steps in place.
   */
  cards?: boolean
}

/**
 * A goal below its header: its stages as sections of steps, opened at the next step. Whoever
 * can edit the goal does it object by object, from each step's and stage's menu, and Coach's
 * suggestions sit where they would go. Staff see the same path, with their own lines under
 * each step; a cohort's path is its plan template, without one learner's schedule or finish.
 */
export default function GoalPath({ goal, color, badge, viewer, perspective, selectedUuid, onSelect, own = false, onOpenActivity, rowExtra, aggregates, stepBody, cards = false }: GoalPathProps) {
  const router = useRouter()
  const hub = useHub()
  const editing = useGoalEditing()
  const proposals = useGoalProposals(goal, own ? viewer.token : undefined)
  const coach = useGoalCoachSession(goal, viewer.token)
  const sections = React.useMemo(() => sectionsOf(goal, Boolean(editing?.structure)), [goal, editing?.structure])
  const nextUuid = nextStep(goal)?.step_uuid
  // On the card path a step opens its tray only when asked for; the old path opens at the step to do next.
  const selected = cards ? selectedUuid : selectedUuid || nextUuid || ''
  const landing = selectedUuid || nextUuid || ''
  const current = goal.current_stage_uuid
  const mover = useMoveToStage(goal, viewer.token, color)
  const learner = perspective === 'learner'
  const cohort = perspective === 'cohort'
  // Staff over a learner's shoulder move stages when the goal lets them; a cohort has no stage it's on.
  const movable = canMoveStages(goal) && !cohort
  // Only the learner working the goal finishes its stages; anyone else just sees which are finished (PN-40, PN-53).
  const finisher = stepAccess(goal, perspective, viewer.viewerUserId).canWork && goal.status === 'active'

  // Open at the step asked for, else the one to do next, like a path that starts where you left off.
  React.useEffect(() => {
    if (!landing) return
    const frame = window.requestAnimationFrame(() => {
      const node = document.getElementById(`step-${landing}`)
      const rect = node?.getBoundingClientRect()
      // Under the pinned plan header counts as out of sight too.
      const top = document.querySelector('[data-plan-header]')?.getBoundingClientRect().bottom ?? 0
      if (node && rect && (rect.top < top || rect.bottom > window.innerHeight)) node.scrollIntoView({ block: 'center' })
    })
    return () => window.cancelAnimationFrame(frame)
    // Only when a goal opens, not after every change to it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goal.goal_uuid])

  const goTo = (stepUuid: string) => { onSelect(stepUuid); document.getElementById(`step-${stepUuid}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }
  const openActivity = onOpenActivity || ((step: Step) => router.push(getUriWithOrg(viewer.orgslug, `/plans/${encodeURIComponent(goal.goal_uuid)}/steps/${encodeURIComponent(step.step_uuid)}/activity`)))
  const ask = hub && learner ? (step: Step) => hub.open({ prompt: step.type === 'complete' ? tr('goals.goal_path.how_do_i_start', 'How do I start “{{title}}” in my goal “{{title2}}”?', { title: step.title, title2: goal.title })
    : tr('goals.goal_path.help_me_with_title_in', 'Help me with “{{title}}” in my goal “{{title2}}”.', { title: step.title, title2: goal.title }), from: planContext(goal.goal_uuid) }) : undefined
  const looseSuggestions = proposals.steps.filter((item) => !item.stageUuid)

  const currentIndex = goal.stages.findIndex((stage) => stage.stage_uuid === current)

  const open = cards && selected ? goalSteps(goal).find((step) => step.step_uuid === selected) : undefined
  const tray = open ? <StepTray goal={goal} step={open} color={color} menu={<StepMenu step={open} />} onClose={() => onSelect('')}>
    {open.state === 'locked' ? <LockedBody step={open} onGoTo={goTo} /> : <StepCard goal={goal} step={open} viewer={viewer} perspective={perspective} onOpenActivity={() => openActivity(open)}
      onAsk={ask && open.state !== 'done' && open.state !== 'waiting' ? () => { onSelect(''); ask(open) } : undefined} />}
  </StepTray> : null

  // A learner's own goal with no more than one stage is one checklist: no stage, no stage menu, no Add a stage, and
  // Finish goal once there's a step (New goal round 1, Henry 2026-12-08). Add stages lives in Goal options.
  if (cards && learner && goal.ownership === 'personal' && goal.stages.length <= 1 && editing?.structure) {
    const steps = goalSteps(goal)
    return <div data-plan="" style={planVars(color)} className="flex flex-col gap-2.5">
      {stepAccess(goal, perspective, viewer.viewerUserId).canWork ? <NeedsYouPill goal={goal} onGo={goTo} chip /> : null}
      {proposals.goalChanges.map((item) => <GoalChangeLine key={item.change.local_id} goal={goal} item={item} token={viewer.token} onSettled={proposals.settle} />)}
      <OwnGoalChecklist goal={goal} stageUuid={goal.stages[0]?.stage_uuid ?? null} ideas={proposals.steps} onSettled={proposals.settle}
        onPlanWithCoach={own && coach.available && !coach.session ? () => void coach.start() : undefined}>
        {steps.length ? <ol className="flex flex-col gap-2.5">{steps.map((step) => <GoalStepCard key={step.step_uuid} goal={goal} step={step} viewer={viewer} perspective={perspective} next={step.step_uuid === nextUuid} selected={step.step_uuid === selected}
          onOpen={() => onSelect(step.step_uuid)} after={<><ScheduleNotes goal={goal} stepUuid={step.step_uuid} className="pt-1" />{proposals.stepChanges.filter((item) => item.change.step_uuid === step.step_uuid).map((item) => <StepChangeLine key={item.change.local_id} goal={goal} item={item} token={viewer.token} onSettled={proposals.settle} />)}</>} />)}</ol> : null}
      </OwnGoalChecklist>
      {proposals.stages.map((item) => <SuggestedStageLine key={item.stage.local_id} goal={goal} item={item} token={viewer.token} onSettled={proposals.settle} />)}
      {steps.length ? <div className="pt-4"><FinishSection goal={goal} token={viewer.token} color={color} orgslug={viewer.orgslug} badge={badge} /></div> : null}
      {tray}
    </div>
  }

  return <div data-plan="" style={planVars(color)} className={cn('flex flex-col', cards ? 'gap-2.5' : 'gap-4')}>
    {learner && stepAccess(goal, perspective, viewer.viewerUserId).canWork ? <NeedsYouPill goal={goal} onGo={goTo} chip={cards} /> : null}
    {proposals.goalChanges.map((item) => <GoalChangeLine key={item.change.local_id} goal={goal} item={item} token={viewer.token} onSettled={proposals.settle} />)}
    {sections.length ? sections.map((section) => {
      const sectionDone = section.steps.filter((step) => step.state === 'done').length
      const active = Boolean(section.stage && section.stage.stage_uuid === current)
      const place = !section.stage || currentIndex < 0 ? 'next' : section.index < currentIndex ? 'past' : active ? 'current' : 'next'
      const suggested = section.stage ? proposals.steps.filter((item) => item.stageUuid === section.stage!.stage_uuid) : looseSuggestions
      // A stage the goal hasn't reached says once why its steps are closed, instead of every row saying it.
      const waiting = !cohort && Boolean(section.stage) && section.steps.length > 0 && section.steps.every((step) => step.state === 'locked' && step.locked_reason?.kind === 'stage')
      const when = stageDate(goal, section, place) || (waiting ? tr('lit.goal_path.opens_when_the_goal_moves', 'Opens when the goal moves on to it') : '')
      const titled = sections.length > 1 || (section.title !== 'Steps' && section.title !== goal.title) || Boolean(editing?.structure)
      // The stage the goal is on sits on a quiet surface of the goal's colour; every stage keeps the same inset so the path lines up.
      return <section key={section.key} id={section.stage ? `goal-stage-${section.stage.stage_uuid}` : undefined} aria-label={section.title} aria-current={active && sections.length > 1 ? 'step' : undefined}
        className={cn('flex', cards ? 'scroll-mt-[calc(var(--test-persona-bar-h,0px)+var(--join-banner-h,0px)+var(--plan-header-h,0px))]' : 'scroll-mt-24', 'flex-col', cards ? 'gap-2.5' : 'gap-3 rounded-3xl px-2 py-4 sm:px-4', !cards && active && sections.length > 1 && 'bg-[color-mix(in_srgb,var(--plan-face)_9%,transparent)]')}>
        {!cards && section.stage && sections.length > 1 && !cohort ? <PlanStageHeader number={section.index + 1} name={section.title} done={sectionDone} total={section.steps.length}
          className={cn('sticky z-10 top-[calc(var(--test-persona-bar-h,0px)+var(--join-banner-h,0px)+4rem)]', place === 'past' && 'opacity-90')} /> : null}
        {/* The stage being scrolled through stays in view under the plan header (D-2); its count went to the plan
            header's progress line and the finish stage bar (PN-04). */}
        {cards ? <>
          <PlanStageDivider label={section.stage ? tr('goals.goal_path.stage_n', 'Stage {{number}}', { number: section.index + 1 }) : ''} name={section.title} quiet={place === 'next'}
            end={section.stage ? <StageMenu stage={section.stage} index={section.index} onMakeCurrent={movable && !active ? () => mover.ask(section.stage!) : undefined} /> : null}
            className={section.stage ? 'sticky top-[calc(var(--test-persona-bar-h,0px)+var(--join-banner-h,0px)+var(--plan-header-h,0px))] z-10 -mx-4 bg-background px-4' : undefined} />
          <div className="-mt-1.5 flex flex-col items-center gap-1 empty:hidden">
            {when ? <p className="text-xs font-medium text-muted-foreground">{when}</p> : null}
            {!cohort ? <ScheduleNotes goal={goal} stageUuid={section.stage?.stage_uuid} /> : null}
          </div>
        </> : titled ? <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {section.stage && sections.length > 1 && !cohort ? null : <h2 className={cn('text-xl font-extrabold tracking-tight', place === 'past' && 'text-foreground/70')}>{section.title}</h2>}
            {when ? <p className="text-sm font-semibold text-muted-foreground">{when}</p> : null}
            {!cohort ? <ScheduleNotes goal={goal} stageUuid={section.stage?.stage_uuid} className="mt-1" /> : null}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {section.steps.length && !cohort && !(section.stage && sections.length > 1) ? <span className="text-xs font-bold text-muted-foreground">{tr('goals.goal_path.sectiondone_of_length', '{{sectionDone}} of {{length}}', { sectionDone, length: section.steps.length })}</span> : null}
            {section.stage ? <StageMenu stage={section.stage} index={section.index} onMakeCurrent={movable && !active ? () => mover.ask(section.stage!) : undefined} /> : null}
          </div>
        </div> : null}
        {section.stage ? proposals.stageChanges.filter((item) => item.change.stage_uuid === section.stage!.stage_uuid).map((item) => <StageChangeLine key={item.change.local_id} goal={goal} item={item} token={viewer.token} onSettled={proposals.settle} />) : null}
        {cards && section.steps.length ? <ol className="flex flex-col gap-2.5">
          {section.steps.map((step) => <GoalStepCard key={step.step_uuid} goal={goal} step={step} viewer={viewer} perspective={perspective} next={step.step_uuid === nextUuid} selected={step.step_uuid === selected}
            onOpen={() => onSelect(step.step_uuid)} after={<>{!cohort ? <ScheduleNotes goal={goal} stepUuid={step.step_uuid} className="pt-1" /> : null}{proposals.stepChanges.filter((item) => item.change.step_uuid === step.step_uuid).map((item) => <StepChangeLine key={item.change.local_id} goal={goal} item={item} token={viewer.token} onSettled={proposals.settle} />)}</>} />)}
        </ol> : section.steps.length ? <ol className="flex flex-col">
          {section.steps.map((step, index) => <GoalStepRow key={step.step_uuid} goal={goal} step={step} viewer={viewer} perspective={perspective} selected={step.step_uuid === selected} last={index === section.steps.length - 1}
            onSelect={() => onSelect(step.step_uuid)} onGoTo={goTo} onOpenActivity={() => openActivity(step)} onAsk={ask ? () => ask(step) : undefined}
            menu={<StepMenu step={step} />} aggregate={aggregates?.[step.step_uuid]} body={stepBody?.(step)} stageSaysWhy={waiting && titled}
            after={<>{!cohort ? <ScheduleNotes goal={goal} stepUuid={step.step_uuid} className="pb-1" /> : null}{proposals.stepChanges.filter((item) => item.change.step_uuid === step.step_uuid).map((item) => <StepChangeLine key={item.change.local_id} goal={goal} item={item} token={viewer.token} onSettled={proposals.settle} />)}{rowExtra?.(step, { selected: step.step_uuid === selected })}</>} />)}
        </ol> : <p className={cn('text-sm text-muted-foreground', cards ? 'text-center' : 'ml-[72px]')}>{tr('goals.goal_path.no_steps_here_yet', 'No steps here yet.')}</p>}
        {cards ? <AddStepButton stageUuid={section.stage?.stage_uuid ?? null} className="ml-0 w-full justify-center rounded-2xl border-[1.5px] border-dashed border-edge" /> : null}
        {section.stage && !cohort ? <StageFinishLine goal={goal} stage={section.stage} number={section.index + 1} canFinish={finisher} color={color} orgslug={viewer.orgslug} token={viewer.token} cards={cards} /> : null}
        {suggested.length ? <ul aria-label={tr('goals.goal_path.suggested_steps', 'Suggested steps')} className="flex flex-col">
          {suggested.map((item) => <SuggestedStepLine key={item.step.local_id} goal={goal} item={item} token={viewer.token} onSettled={proposals.settle} />)}
        </ul> : null}
        <div className="flex flex-wrap items-center gap-1">
          {cards ? null : <AddStepButton stageUuid={section.stage?.stage_uuid ?? null} />}
          {editing?.structure && own && coach.available && !coach.session && !section.steps.length && !suggested.length && section.stage ? <button type="button" onClick={() => void coach.start(`Suggest a few steps for the stage “${section.title}”.`)}
            className="flex min-h-10 items-center gap-2 rounded-xl px-2 text-sm font-bold text-muted-foreground transition hover:bg-muted hover:text-foreground"><Sparkles size={14} aria-hidden="true" />{tr('goals.goal_header_actions.plan_with_coach', 'Plan with Coach')}</button> : null}
        </div>
      </section>
    }) : <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-border px-6 py-10 text-center">
      <p className="font-bold">{tr('goals.goal_path.no_steps_yet', 'No steps yet')}</p>
      <AddStepButton stageUuid={null} className="ml-0 justify-center" />
    </div>}
    {proposals.stages.map((item) => <SuggestedStageLine key={item.stage.local_id} goal={goal} item={item} token={viewer.token} onSettled={proposals.settle} />)}
    <AddStageButton />
    {mover.sheet}
    {!cohort ? <FinishSection goal={goal} token={viewer.token} color={color} orgslug={viewer.orgslug} badge={badge} /> : null}
    {tray}
  </div>
}

