'use client'

import { Tx } from '@components/Utils/useContentTranslation'
import React from 'react'
import Link from 'next/link'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { Briefcase, Flag, ListChecks, X } from '@phosphor-icons/react'
import { PLAN_ACCENT, PLAN_FACE, PLAN_FACE_INK, PLAN_SOFT } from '@components/Plans/parts/planShades'
import { planVars } from '@components/Goals/planColors'
import { stepDefinition } from '@components/Goals/steps'
import { stepIcon } from '@components/Goals/steps/stepIcons'
import { sentHref, sentOf } from '@components/Goals/steps/StepPortfolio'
import { shortDate } from '@components/Goals/path/stepText'
import { getUriWithOrg } from '@services/config/config'
import { goalSteps, type Goal, type Step } from '@services/goals/types'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'

/**
 * Whether the page shows its right panel: the panel host takes up room only where the content area is wide enough
 * for it beside the 560 column (breakpoints follow the content area, not the window); narrower, the tray is a sheet.
 */
export function usePanelShown(host: HTMLElement | null | undefined) {
  const [shown, setShown] = React.useState(false)
  React.useEffect(() => {
    if (!host || typeof ResizeObserver === 'undefined') { setShown(false); return }
    const update = () => setShown(host.getBoundingClientRect().width > 0)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(host)
    return () => observer.disconnect()
  }, [host])
  return shown
}

/** "Stage 2 · Due Fri, Dec 5": where a step sits and when it's due, over its title in the tray. */
export function trayEyebrow(goal: Goal, step: Step): string {
  const index = goal.stages.findIndex((stage) => stage.steps.some((item) => item.step_uuid === step.step_uuid))
  const where = index >= 0 ? tr('goals.plan_panel.stage_n', 'Stage {{number}}', { number: index + 1 }) : ''
  const due = step.due_date ? tr('goals.plan_panel.due', 'Due {{date}}', { date: shortDate(step.due_date) }) : ''
  return [where, due].filter(Boolean).join(' · ')
}

/** The open step's tray head: its icon, where it sits, its title, its menu and a close button. */
function TrayHead({ goal, step, menu, onClose, Title }: { goal: Goal; step: Step; menu?: React.ReactNode; onClose: () => void; Title: React.ElementType }) {
  const Glyph = stepIcon(step, stepDefinition(step.type).icon)
  const eyebrow = trayEyebrow(goal, step)
  return <div className="flex items-center gap-3">
    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full" style={{ background: PLAN_FACE, color: PLAN_FACE_INK }} aria-hidden="true">{React.createElement(Glyph, { size: 22 })}</span>
    <div className="grid min-w-0 flex-1 gap-0.5">
      {eyebrow ? <p className="truncate text-xs font-extrabold uppercase leading-4 tracking-[0.04em] text-muted-foreground">{eyebrow}</p> : null}
      <Title className="text-[22px] font-bold leading-7 tracking-[-0.02em] text-foreground">{goal.source !== 'none' ? <Tx text={step.title} /> : step.title}</Title>
    </div>
    {menu ? <span className="shrink-0">{menu}</span> : null}
    <button type="button" onClick={onClose} aria-label={tr('goals.plan_panel.close', 'Close')} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2"><X size={22} weight="bold" aria-hidden="true" /></button>
  </div>
}

/** The tray in the right panel takes focus when a step opens in it, so a keyboard lands where the step is. */
function WideTray({ label, uuid, children }: { label: string; uuid: string; children: React.ReactNode }) {
  const ref = React.useRef<HTMLElement>(null)
  React.useEffect(() => { ref.current?.focus({ preventScroll: true }) }, [uuid])
  return <section ref={ref} tabIndex={-1} aria-label={label} data-step-tray={uuid} className="flex min-h-full flex-col gap-4 p-6 outline-none">{children}</section>
}

/**
 * The step tray (frames C and D): the open step's head over its card. On a phone it's a sheet from the bottom;
 * beside the goal's column on a wide screen it fills the right panel. Wider than a phone but with no room for the
 * panel (Coach open beside the page, say), it's a modal in the middle of the screen: no bottom sheets on desktop.
 */
export function StepTray({ goal, step, color, wide, menu, onClose, children }: {
  goal: Goal; step: Step; color: string; wide: boolean; menu?: React.ReactNode; onClose: () => void; children: React.ReactNode
}) {
  if (wide) return <WideTray label={step.title} uuid={step.step_uuid}>
    <TrayHead goal={goal} step={step} menu={menu} onClose={onClose} Title="h2" />
    <div className="flex flex-col gap-3">{children}</div>
  </WideTray>
  return <DialogPrimitive.Root open onOpenChange={(open) => { if (!open) onClose() }}>
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-[var(--z-modal)] bg-black/40 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
      <DialogPrimitive.Content data-plan="" data-step-tray={step.step_uuid} style={planVars(color)} aria-describedby={undefined}
        className="fixed inset-x-0 bottom-0 z-[var(--z-modal)] flex max-h-[88svh] flex-col overflow-y-auto rounded-t-[28px] bg-card px-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-3 shadow-2xl outline-none data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:max-h-[min(720px,calc(100dvh-4rem))] sm:w-[520px] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[28px] sm:p-6 sm:data-[state=open]:slide-in-from-bottom-0 sm:data-[state=open]:zoom-in-95">
        <span aria-hidden="true" className="mx-auto mb-3 h-1.5 w-10 shrink-0 rounded-full bg-border sm:hidden" />
        <TrayHead goal={goal} step={step} menu={menu} onClose={onClose} Title={DialogPrimitive.Title} />
        <div className="mt-4 flex flex-col gap-3">{children}</div>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  </DialogPrimitive.Root>
}

/**
 * The right panel with no step open (desktop frames A, B, N, O): the goal's stages, the one it's on first marked,
 * each going to its place on the path, and what its steps have put in the portfolio so far.
 */
export function GoalOverview({ goal, orgslug }: { goal: Goal; orgslug: string }) {
  const made = goalSteps(goal).filter((step) => step.state === 'done' && sentOf(step))
  const go = (stageUuid: string) => document.getElementById(`goal-stage-${stageUuid}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  return <section aria-label={tr('goals.plan_panel.this_goal', 'This goal')} className="flex flex-col gap-6 p-6">
    <div className="grid gap-2">
      <p className="text-xs font-extrabold uppercase tracking-[0.04em] text-muted-foreground">{tr('goals.plan_panel.this_goal', 'This goal')}</p>
      <h2 className="text-xl font-bold leading-7 tracking-[-0.02em]">{goal.source !== 'none' ? <Tx text={goal.title} /> : goal.title}</h2>
    </div>
    {goal.stages.length ? <ul className="-mt-2 grid gap-2">{goal.stages.map((stage, index) => {
      const current = stage.stage_uuid === goal.current_stage_uuid
      const done = stage.steps.filter((step) => step.state === 'done').length
      const Mark = current ? Flag : ListChecks
      return <li key={stage.stage_uuid}><button type="button" onClick={() => go(stage.stage_uuid)} aria-current={current ? 'step' : undefined}
        className={cn('flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2', current ? 'border-border bg-muted' : 'border-border bg-card')}>
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full" style={current ? { background: PLAN_FACE, color: PLAN_FACE_INK } : { background: PLAN_SOFT, color: PLAN_ACCENT }} aria-hidden="true"><Mark size={16} weight="bold" /></span>
        <span className="grid min-w-0 flex-1">
          <span className="truncate text-[15px] font-semibold">{stage.title}</span>
          <span className="truncate text-xs font-medium text-muted-foreground">{tr('goals.plan_panel.stage_progress', 'Stage {{number}} · {{done}} of {{total}} done', { number: index + 1, done, total: stage.steps.length })}</span>
        </span>
      </button></li>
    })}</ul> : null}
    <div className="grid gap-2">
      <p className="text-xs font-extrabold uppercase tracking-[0.04em] text-muted-foreground">{tr('goals.plan_panel.made_so_far', 'Made so far')}</p>
      {made.length ? <ul className="grid gap-2">{made.map((step) => {
        const sent = sentOf(step)!
        return <li key={step.step_uuid}><Link href={getUriWithOrg(orgslug, sentHref(sent))} className="flex items-center gap-3 rounded-2xl border border-border bg-card px-3 py-2.5 transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2">
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full" style={{ background: PLAN_SOFT, color: PLAN_ACCENT }} aria-hidden="true"><Briefcase size={16} weight="bold" /></span>
          <span className="grid min-w-0 flex-1"><span className="truncate text-[15px] font-semibold">{sent.title}</span><span className="truncate text-xs font-medium text-muted-foreground">{step.title}</span></span>
        </Link></li>
      })}</ul> : <p className="px-2 text-sm text-muted-foreground">{tr('goals.plan_panel.nothing_yet', 'Nothing yet. Steps that go in your portfolio show up here when you finish them.')}</p>}
    </div>
  </section>
}
