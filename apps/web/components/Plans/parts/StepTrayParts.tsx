'use client'

import type { ReactNode } from 'react'
import { Briefcase, CalendarBlank, Camera, Check, CheckSquare, ChartLineUp, FileText, IdentificationCard, PencilSimple, Plus, X, type Icon } from '@phosphor-icons/react'
import { Button } from '@components/ui/button'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'

/** The things a step can ask for (D-5, D-6): a file (one or more), photo, written answer, checkbox, tracker or due date. */
export type StepPartKind = 'file' | 'photo' | 'text' | 'check' | 'tracker' | 'date'

export const PART_ICONS: Record<StepPartKind, Icon> = { file: FileText, photo: Camera, text: PencilSimple, check: CheckSquare, tracker: ChartLineUp, date: CalendarBlank }

export const partKindLabel = (kind: StepPartKind) => ({
  file: tr('plans.parts.file', 'File'), photo: tr('plans.parts.photo', 'Photo'), text: tr('plans.parts.text', 'Written answer'),
  check: tr('plans.parts.check', 'Checkbox'), tracker: tr('plans.parts.tracker', 'Tracker'), date: tr('plans.parts.date', 'Due date'),
})[kind]

/**
 * D-5 Step part row: one thing a step asks for, in the step's tray. Required parts gate Complete; optional ones
 * don't. Saved shows what was added (its file name, the start of the answer) and the button becomes Change.
 */
export function StepPartRow({ kind, label, required, saved, onAction, actionLabel, disabled = false, className }: {
  kind: StepPartKind
  label: string
  required: boolean
  /** What was added; empty means not saved yet. */
  saved?: ReactNode
  onAction?: () => void
  actionLabel?: string
  disabled?: boolean
  className?: string
}) {
  const Glyph = saved ? Check : PART_ICONS[kind]
  const detail = saved || `${partKindLabel(kind)} · ${required ? tr('plans.parts.required', 'required') : tr('plans.parts.optional', 'optional')}`
  return <div className={cn('flex items-center gap-3 rounded-2xl border-[1.5px] bg-background p-3', saved ? 'border-good' : 'border-edge', className)} data-part-kind={kind} data-saved={saved ? '' : undefined}>
    <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-full', saved ? 'bg-good text-card' : 'bg-brand-soft text-brand')} aria-hidden="true"><Glyph size={24} weight="bold" /></span>
    <span className="grid min-w-0 flex-1 gap-0.5">
      <span className="truncate text-[15px] font-semibold leading-[22px] tracking-[-0.02em] text-foreground">{label}</span>
      <span className="truncate text-xs font-medium leading-4 tracking-[-0.02em] text-muted-foreground">{detail}</span>
    </span>
    {onAction ? <Button type="button" variant="surface" onClick={onAction} disabled={disabled} aria-label={`${actionLabel || (saved ? tr('plans.parts.change', 'Change') : tr('plans.parts.add', 'Add'))}: ${label}`}
      className="h-9 shrink-0 px-4 text-xs font-extrabold uppercase tracking-[0.04em]">
      {actionLabel || (saved ? tr('plans.parts.change', 'Change') : tr('plans.parts.add', 'Add'))}
    </Button> : null}
  </div>
}

/** D-6 Add a part chip: in new step and edit, under To finish it. Adding none makes a check-only step. */
export function AddPartChip({ kind, onAdd, disabled = false }: { kind: StepPartKind; onAdd: () => void; disabled?: boolean }) {
  return <button type="button" onClick={onAdd} disabled={disabled} data-add-part={kind}
    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card py-2 pl-2.5 pr-3 text-[13px] font-semibold leading-[18px] tracking-[-0.02em] text-foreground transition-colors hover:border-brand/60 hover:bg-brand-soft/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50">
    <Plus size={24} weight="bold" className="text-brand" aria-hidden="true" />
    {partKindLabel(kind)}
  </button>
}

/** The outcomes a step can have (D-7); more kinds come later. */
export type StepOutcomeKind = 'project' | 'experience'

/** D-7 Outcome row: one outcome in a step's When it's done section. Setup never asks new or existing. */
export function OutcomeRow({ kind, detail, onRemove }: { kind: StepOutcomeKind; detail?: string; onRemove?: () => void }) {
  const label = kind === 'project' ? tr('plans.outcome.project', 'Portfolio project') : tr('plans.outcome.experience', 'Portfolio experience')
  const Glyph = kind === 'project' ? Briefcase : IdentificationCard
  return <div className="flex items-center gap-3 rounded-2xl bg-ask-soft py-3 pl-3 pr-2" data-outcome={kind}>
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ask text-card" aria-hidden="true"><Glyph size={24} weight="bold" /></span>
    <span className="grid min-w-0 flex-1 gap-0.5">
      <span className="truncate text-[15px] font-semibold leading-[22px] tracking-[-0.02em] text-foreground">{label}</span>
      <span className="truncate text-xs font-medium leading-4 tracking-[-0.02em] text-muted-foreground">{detail || tr('plans.outcome.when_finished', 'You choose new or existing when you finish')}</span>
    </span>
    {onRemove ? <button type="button" onClick={onRemove} aria-label={tr('plans.outcome.remove', 'Remove {{label}}', { label })}
      className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-card hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ask">
      <X size={24} weight="bold" aria-hidden="true" />
    </button> : null}
  </div>
}
