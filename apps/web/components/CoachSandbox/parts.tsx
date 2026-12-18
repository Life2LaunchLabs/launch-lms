'use client'

import type { ReactNode } from 'react'
import { ArrowLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { SandboxView } from '@services/coach/sandbox'

// The Coach sandbox sidebar's parts (DEV-381, Figma "Coach agents + sandbox" R4 parts): Launch tokens only, so they
// follow the learner's look in light and dark.

/** The demo learner's first name, as the cast names them. */
export const learnerName = (view: SandboxView) => view.cast.find((person) => person.user_id === view.learner_user_id)?.first_name || 'the learner'

export const card = 'rounded-2xl border border-border bg-card'
export const cardTitle = 'text-[11px] font-bold uppercase tracking-[0.06em] text-muted-foreground'
export const sectionTitle = 'px-1 text-[11px] font-extrabold uppercase tracking-[0.08em] text-muted-foreground'
export const quiet = 'text-xs leading-4 text-muted-foreground'
export const showLink = 'shrink-0 text-xs font-semibold text-[var(--org-primary-color,hsl(var(--brand)))] hover:underline'

const PILLS = {
  live: 'bg-good-soft text-good',
  testing: 'bg-ask-soft text-ask',
  draft: 'border border-border text-muted-foreground',
  changed: 'bg-ask-soft text-ask',
  good: 'bg-good-soft text-good',
  off: 'border border-border text-muted-foreground',
  quiet: 'bg-muted text-muted-foreground',
} as const
export type PillTone = keyof typeof PILLS

export function Pill({ tone, children, className }: { tone: PillTone; children: ReactNode; className?: string }) {
  return <span className={cn('inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold leading-4', PILLS[tone], className)}>{children}</span>
}

const STATUS: Record<string, { tone: PillTone; label: string }> = { live: { tone: 'live', label: 'Live' }, testing: { tone: 'testing', label: 'Testing' }, draft: { tone: 'draft', label: 'Draft' } }
export function AgentStatus({ status }: { status: string }) {
  const pill = STATUS[status] || STATUS.draft
  return <Pill tone={pill.tone}>{pill.label}</Pill>
}

/** A panel's head: back arrow, title, and an action on the right (R4/Panel head). */
export function PanelHead({ title, onBack, action, sub }: { title: ReactNode; onBack?: () => void; action?: ReactNode; sub?: ReactNode }) {
  return <div className="mb-3">
    <div className="flex min-h-9 items-center gap-2">
      {onBack ? <button type="button" onClick={onBack} aria-label="Back" className="-ml-1 grid h-8 w-8 shrink-0 place-items-center rounded-full text-foreground hover:bg-muted"><ArrowLeft className="h-5 w-5" aria-hidden /></button> : null}
      <h2 className="min-w-0 flex-1 truncate text-lg font-extrabold tracking-[-0.02em] text-foreground">{title}</h2>
      {action}
    </div>
    {sub ? <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p> : null}
  </div>
}

/** One label and value per line: what Coach knows or sees. */
export function Lines({ lines, empty = 'Nothing yet' }: { lines: { label: string; value: string }[]; empty?: string }) {
  if (!lines.length) return <p className="text-[13px] text-foreground">{empty}</p>
  return <dl className="grid grid-cols-[84px_1fr] gap-x-3 gap-y-1.5 text-[13px] leading-[18px]">
    {lines.map((line, index) => <div key={`${line.label}:${index}`} className="contents">
      <dt className="text-muted-foreground">{line.label}</dt>
      <dd className="min-w-0 break-words text-foreground">{line.value}</dd>
    </div>)}
  </dl>
}

/** A list of rows in one card with dividers (Context, Session details, Tools). */
export function RowList({ children, label }: { children: ReactNode; label?: string }) {
  return <ul aria-label={label} className={cn(card, 'divide-y divide-border overflow-hidden')}>{children}</ul>
}

/** A row that opens something: title, a line under it, and a chevron. */
export function OpenRow({ title, detail, onClick, trailing, selected }: { title: ReactNode; detail?: ReactNode; onClick: () => void; trailing?: ReactNode; selected?: boolean }) {
  return <li><button type="button" onClick={onClick} aria-current={selected || undefined}
    className={cn('flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-raised', selected && 'bg-muted')}>
    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-foreground">{title}</span>{detail ? <span className="mt-0.5 block text-xs text-muted-foreground">{detail}</span> : null}</span>
    {trailing ?? <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />}
  </button></li>
}

/** R4/Section card: icon, title with a Changed pill, one summary line, chevron. */
export function SectionCard({ icon, title, summary, changed, onClick }: { icon: ReactNode; title: string; summary: string; changed: boolean; onClick: () => void }) {
  return <button type="button" onClick={onClick} className={cn(card, 'flex w-full items-center gap-3 p-4 text-left hover:bg-raised')}>
    <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-muted text-foreground [&_svg]:h-5 [&_svg]:w-5">{icon}</span>
    <span className="min-w-0 flex-1">
      <span className="flex items-center gap-2 text-[15px] font-bold text-foreground">{title}{changed ? <Pill tone="changed">Changed</Pill> : null}</span>
      <span className="mt-0.5 block text-xs leading-4 text-muted-foreground">{summary}</span>
    </span>
    <ChevronRight aria-hidden className="h-5 w-5 shrink-0 text-muted-foreground" />
  </button>
}

export function Loading({ children }: { children: ReactNode }) {
  return <p role="status" className="text-sm text-muted-foreground">{children}</p>
}

export function Problem({ children }: { children: ReactNode }) {
  return <p role="alert" className="text-sm text-destructive">{children}</p>
}
