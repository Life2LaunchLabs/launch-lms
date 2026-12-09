'use client'

import { Tx } from '@components/Utils/useContentTranslation'
import React from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X } from '@phosphor-icons/react'
import { PLAN_FACE, PLAN_FACE_INK } from '@components/Plans/parts/planShades'
import { planVars } from '@components/Goals/planColors'
import { stepDefinition } from '@components/Goals/steps'
import { stepIcon } from '@components/Goals/steps/stepIcons'
import { shortDate } from '@components/Goals/path/stepText'
import type { Goal, Step } from '@services/goals/types'
import { tr } from '@/lib/tr'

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

/**
 * The step tray (frames C and D): the open step's head over its card. On a phone it's a sheet from the bottom;
 * wider, it's a modal in the middle of the screen (Henry, 2026-12-08: no bottom sheets and no right panel on desktop).
 */
export function StepTray({ goal, step, color, menu, onClose, children }: {
  goal: Goal; step: Step; color: string; menu?: React.ReactNode; onClose: () => void; children: React.ReactNode
}) {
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
