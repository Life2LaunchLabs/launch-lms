'use client'

import React from 'react'
import Link from 'next/link'
import { useSWRConfig } from 'swr'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { Briefcase, ChevronRight, Files, Loader2, Medal, Route, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { planVars } from '@components/Goals/planColors'
import { getUriWithOrg } from '@services/config/config'
import { goalsApi, goalUrl } from '@services/goals/goals'
import { routePaths } from '@services/routing/paths'
import type { Goal, Stage, StageMade, StageSummary } from '@services/goals/types'
import { cn } from '@/lib/utils'
import { FinishStageBar } from '@components/Plans/parts'

import { tr } from '@/lib/tr'

/** Steps of the stage not done yet, by the API's count when it gives one (PN-40). */
export const stepsToGo = (stage: Stage) => stage.to_go ?? stage.steps.filter((step) => step.state !== 'done').length

/** What the stage's finish line says under its button. */
export function finishLine(stage: Stage): string {
  if (stage.finished_at) return ''
  const left = stepsToGo(stage)
  if (!stage.steps.length) return tr('goals.stage_finish.add_steps', 'Add steps to finish this stage')
  if (!left) return tr('goals.stage_finish.every_step_done', 'Every step is done')
  return left === 1 ? tr('goals.stage_finish.one_step_to_go', '1 step to go') : tr('goals.stage_finish.steps_to_go', '{{left}} steps to go', { left })
}

/** Where an item the stage made opens: the portfolio item, or the step it came from. */
export function madeHref(item: StageMade, goalUuid: string): string {
  if (item.kind === 'project' && item.item_uuid) return routePaths.org.portfolioProjectDetail(item.item_uuid)
  if (item.kind === 'experience' && item.item_uuid) return routePaths.org.portfolioTimelineDetail(item.item_uuid)
  return `/plans/${encodeURIComponent(goalUuid)}?step=${encodeURIComponent(item.step_uuid)}`
}

/** The celebration's numbers: steps, days and what came out of it. */
export function stageChips(summary: StageSummary): string[] {
  const chips = [summary.steps === 1 ? tr('goals.stage_finish.one_step', '1 step') : tr('goals.stage_finish.n_steps', '{{count}} steps', { count: summary.steps }),
    summary.days === 1 ? tr('goals.stage_finish.one_day', '1 day') : tr('goals.stage_finish.n_days', '{{count}} days', { count: summary.days })]
  if (summary.outcomes) chips.push(summary.outcomes === 1 ? tr('goals.stage_finish.one_outcome', '1 outcome') : tr('goals.stage_finish.n_outcomes', '{{count}} outcomes', { count: summary.outcomes }))
  return chips
}

/**
 * The end of a stage (PN-40): a button that lights up once every step in it is done. The learner
 * working the goal finishes it; anyone else sees whether it's finished. Finished, it opens the
 * celebration again.
 */
export function StageFinishLine({ goal, stage, number, canFinish, color, orgslug, token, cards = false }: { goal: Goal; stage: Stage; number: number; canFinish: boolean; color: string; orgslug: string; token?: string; cards?: boolean }) {
  const { mutate } = useSWRConfig()
  const [busy, setBusy] = React.useState(false)
  const [summary, setSummary] = React.useState<StageSummary | null>(null)
  if (!stage.steps.length) return null
  const ready = !stepsToGo(stage)
  const done = Boolean(stage.finished_at)
  if (!canFinish && !done) return null
  const open = async () => {
    setBusy(true)
    try {
      if (done) setSummary(await goalsApi.finishedStage(goal.goal_uuid, stage.stage_uuid, token))
      else {
        const result = await goalsApi.finishStage(goal.goal_uuid, stage.stage_uuid, token)
        setSummary(result.stage)
        await mutate(goalUrl(goal.goal_uuid), result.goal, { revalidate: false })
      }
    } catch (error: any) {
      toast.error(error?.message || tr('goals.stage_finish.could_not_finish', 'Could not finish this stage'))
    } finally {
      setBusy(false)
    }
  }
  const line = finishLine(stage)
  return <div className={cn(cards ? 'pt-2.5' : 'ml-[72px]', 'flex flex-col items-stretch gap-1.5')}>
    {cards && !done ? <FinishStageBar number={number} ready={ready} finishing={busy} onFinish={() => void open()} /> : <button type="button" disabled={busy || (!done && !ready)} onClick={() => void open()}
      className={cn('flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-5 text-sm font-extrabold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2',
        done ? 'border-2 border-[var(--plan-face)] bg-card text-[var(--plan-accent)] hover:bg-[color-mix(in_srgb,var(--plan-face)_10%,hsl(var(--card)))]'
          : ready ? 'bg-[var(--plan-face)] text-[var(--plan-face-ink)] shadow-[0_4px_0_var(--plan-edge)] hover:brightness-105 active:translate-y-0.5 active:shadow-none'
            : 'cursor-not-allowed bg-muted text-muted-foreground shadow-[0_4px_0_hsl(var(--edge))]')}>
      {busy ? <Loader2 size={16} className="animate-spin" /> : <Medal size={16} aria-hidden="true" />}
      {done ? tr('goals.stage_finish.stage_done_see', 'Stage {{number}} done · See what came out of it', { number }) : tr('goals.stage_finish.finish_stage', 'Finish stage {{number}}', { number })}
    </button>}
    {line ? <p className="text-center text-xs font-semibold text-muted-foreground">{line}</p> : null}
    {summary ? <StageCelebration goal={goal} summary={summary} color={color} orgslug={orgslug} token={token} onClose={() => setSummary(null)} /> : null}
  </div>
}

const MADE_ICON = { project: Briefcase, experience: Route, files: Files } as const

/** Finishing a stage (PN-41): the celebration first, then everything the stage made in one list. */
export function StageCelebration({ goal, summary, color, orgslug, token, onClose }: { goal: Goal; summary: StageSummary; color: string; orgslug: string; token?: string; onClose: () => void }) {
  const { mutate } = useSWRConfig()
  const [moving, setMoving] = React.useState(false)
  const next = summary.next
  const onward = next && goal.current_stage_uuid !== next.stage_uuid && goal.status === 'active'
  const goOn = async () => {
    if (!onward || !next) return onClose()
    setMoving(true)
    try {
      const updated = await goalsApi.setCurrentStage(goal.goal_uuid, next.stage_uuid, token)
      await mutate(goalUrl(goal.goal_uuid), updated, { revalidate: false })
      onClose()
      window.requestAnimationFrame(() => document.getElementById(`goal-stage-${next.stage_uuid}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    } catch (error: any) {
      toast.error(error?.message || tr('goals.stage_finish.could_not_move_on', 'Could not move on'))
    } finally {
      setMoving(false)
    }
  }
  return <DialogPrimitive.Root open onOpenChange={(open) => { if (!open) onClose() }}>
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-[var(--z-modal)] bg-black/50 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
      <DialogPrimitive.Content data-plan="" style={planVars(color)} aria-describedby="stage-celebration-line"
        className="fixed inset-0 z-[var(--z-modal)] flex flex-col overflow-y-auto bg-background outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 sm:inset-auto sm:left-1/2 sm:top-1/2 sm:max-h-[90vh] sm:w-[440px] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:shadow-2xl">
        <div className="relative flex shrink-0 flex-col items-center overflow-hidden rounded-b-[2rem] bg-[var(--plan-face)] px-6 pb-7 pt-5 text-center text-[var(--plan-face-ink)] sm:rounded-t-3xl">
          <div className="flex w-full items-center justify-between gap-3">
            <p className="truncate text-sm font-bold opacity-90">{goal.title}</p>
            <DialogPrimitive.Close aria-label={tr('goals.stage_finish.close', 'Close')} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl transition hover:bg-black/10 focus-visible:outline focus-visible:outline-2"><X size={20} /></DialogPrimitive.Close>
          </div>
          <Confetti />
          <span aria-hidden="true" className="relative mt-6 grid h-32 w-32 place-items-center rounded-full bg-[var(--plan-face-ink)] text-[var(--plan-face)] shadow-[0_6px_0_var(--plan-edge)] motion-safe:animate-[bounce_1s_ease-out_1]"><Medal size={52} strokeWidth={2.25} /></span>
          <DialogPrimitive.Title className="relative mt-6 text-3xl font-extrabold tracking-tight">{tr('goals.stage_finish.stage_n_done', 'Stage {{number}} done!', { number: summary.number })}</DialogPrimitive.Title>
          <p id="stage-celebration-line" className="relative mt-2 text-sm font-semibold opacity-90">{summary.milestone || summary.title}</p>
          <ul className="relative mt-4 flex flex-wrap justify-center gap-2" aria-label={tr('goals.stage_finish.in_numbers', 'In numbers')}>
            {stageChips(summary).map((chip) => <li key={chip} className="rounded-full bg-black/15 px-3 py-1 text-xs font-bold">{chip}</li>)}
          </ul>
        </div>
        <section aria-labelledby="stage-made" className="flex flex-1 flex-col gap-2 px-5 py-5">
          <h3 id="stage-made" className="text-xs font-extrabold uppercase tracking-wide text-muted-foreground">{tr('goals.stage_finish.what_came_out_of_it', 'What came out of it')}</h3>
          {summary.made.length ? <ul className="flex flex-col gap-2">
            {summary.made.map((item) => {
              const Mark = MADE_ICON[item.kind] || Files
              return <li key={`${item.kind}-${item.item_uuid || item.step_uuid}`}>
                <Link href={getUriWithOrg(orgslug, madeHref(item, goal.goal_uuid))} onClick={item.kind === 'files' ? onClose : undefined}
                  className="flex items-center gap-3 rounded-2xl border-2 border-border bg-card p-3 shadow-[0_2px_0_hsl(var(--edge))] transition hover:border-[var(--plan-face)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[color-mix(in_srgb,var(--plan-face)_16%,hsl(var(--card)))] text-[var(--plan-accent)]"><Mark size={20} aria-hidden="true" /></span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-bold">{item.title}</span>
                    {item.line ? <span className="truncate text-xs text-muted-foreground">{item.line}</span> : null}
                  </span>
                  <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-muted-foreground" />
                </Link>
              </li>
            })}
          </ul> : <p className="rounded-2xl border-2 border-dashed px-4 py-3 text-sm text-muted-foreground">{tr('goals.stage_finish.nothing_made', 'Every step is done. Nothing went into your portfolio this time.')}</p>}
        </section>
        <div className="sticky bottom-0 shrink-0 bg-background px-5 pb-5 pt-2">
          <button type="button" disabled={moving} onClick={() => void goOn()}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--plan-face)] px-5 text-sm font-extrabold uppercase tracking-wide text-[var(--plan-face-ink)] shadow-[0_4px_0_var(--plan-edge)] transition hover:brightness-105 active:translate-y-0.5 active:shadow-none">
            {moving ? <Loader2 size={16} className="animate-spin" /> : <ChevronRight size={16} aria-hidden="true" />}
            {onward && next ? tr('goals.stage_finish.on_to_stage', 'On to stage {{number}}', { number: next.number }) : tr('goals.stage_finish.back_to_my_goal', 'Back to my goal')}
          </button>
        </div>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  </DialogPrimitive.Root>
}

const DOTS = [[12, 26, 'bg-amber-300'], [28, 18, 'bg-white'], [8, 50, 'bg-rose-300'], [72, 17, 'bg-white'], [88, 32, 'bg-cyan-200'], [84, 56, 'bg-amber-300'], [18, 64, 'bg-cyan-200'], [70, 44, 'bg-rose-300']] as const

/** A few dots of confetti around the medal; still for anyone who asked for less motion. */
function Confetti() {
  return <span aria-hidden="true" className="pointer-events-none absolute inset-0">
    {DOTS.map(([left, top, tone], index) => <span key={index} className={cn('absolute rounded-full motion-safe:animate-pulse', tone, index % 3 ? 'h-2 w-2' : 'h-3 w-3')} style={{ left: `${left}%`, top: `${top}%`, animationDelay: `${index * 120}ms` }} />)}
  </span>
}
