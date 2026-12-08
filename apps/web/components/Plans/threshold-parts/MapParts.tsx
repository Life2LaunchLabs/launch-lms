'use client'

import { ArrowRight, CaretRight } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { THRESHOLD_SECTIONS, sectionTitle, type ThresholdSection } from './sections'

/**
 * D-43 Branch marker, on the map where a phase's options branch: Threshold, the section the learner is in, a small
 * progress gauge and a counter (x of 5). It opens the threshold (TR-20).
 */
export function BranchMarker({ section, onOpen, compact = false, className }: {
  /** The furthest section the learner has open. */
  section: ThresholdSection
  onOpen?: () => void
  /** Just Threshold and the gauge, for the map's one-line threshold; the section and counter stay in its label. */
  compact?: boolean
  className?: string
}) {
  const at = THRESHOLD_SECTIONS.indexOf(section) + 1
  const total = THRESHOLD_SECTIONS.length
  const name = sectionTitle(section)
  const counter = tr('plans.threshold.counter', '{{at}} of {{total}}', { at, total })
  return <button type="button" onClick={onOpen} aria-label={tr('plans.threshold.marker_label', 'Threshold, {{section}}, section {{at}} of {{total}}. Open the threshold', { section: name, at, total })}
    className={cn('inline-flex max-w-full items-center gap-2 rounded-3xl bg-[#10191e] px-3.5 py-2.5 text-white shadow-[0_2px_6px_rgba(15,26,36,0.18)] transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand dark:bg-[#f3f4f6] dark:text-[#10191e]', className)}>
    <span className="text-[13px] font-bold" aria-hidden="true">{tr('plans.threshold.title', 'Threshold')}</span>
    {compact ? null : <span className="truncate text-xs font-medium text-[#bec4cc] dark:text-[#4b5563]" aria-hidden="true">{name}</span>}
    <span className="flex h-1.5 w-11 shrink-0 overflow-hidden rounded-[3px] bg-white/[0.22] dark:bg-black/[0.15]" aria-hidden="true"><span className="h-full bg-current" style={{ width: `${(at / total) * 100}%` }} /></span>
    {compact ? null : <span className="whitespace-nowrap text-xs font-bold" aria-hidden="true">{counter}</span>}
  </button>
}

/**
 * D-44 Detail row for a new next phase, copied from the current phase (TR-19). Changed: the current value struck
 * through, an arrow and the new value. Same: the current value. Every row has a chevron and opens to change it.
 */
export function DetailRow({ label, current, next, onOpen, className }: {
  label: string
  /** The current phase's value. */
  current: string
  /** The new phase's value, when it differs. */
  next?: string | null
  onOpen?: () => void
  className?: string
}) {
  const changed = next != null && next !== current
  return <button type="button" onClick={onOpen} className={cn('flex w-full items-center gap-2.5 border-b border-border/70 py-[9px] text-left last:border-b-0 focus-visible:outline-2 focus-visible:outline-brand', className)}
    aria-label={changed ? tr('plans.threshold.detail_changed', '{{label}}: {{current}}, changing to {{next}}. Change it', { label, current, next }) : tr('plans.threshold.detail_same', '{{label}}: {{current}}. Change it', { label, current })}>
    <span className="grid min-w-0 flex-1 gap-[3px]" aria-hidden="true">
      <span className="text-xs font-bold text-muted-foreground">{label}</span>
      {changed
        ? <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm"><s className="font-medium text-muted-foreground">{current}</s><ArrowRight size={13} weight="bold" className="text-brand" /><span className="font-bold text-brand-ink">{next}</span></span>
        : <span className="text-sm font-medium text-foreground">{current}</span>}
    </span>
    <CaretRight size={14} className="shrink-0 text-muted-foreground" aria-hidden="true" />
  </button>
}
