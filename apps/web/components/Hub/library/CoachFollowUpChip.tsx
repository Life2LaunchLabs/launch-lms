'use client'

import { Sparkle } from '@phosphor-icons/react'

/** A follow-up the learner can tap instead of typing (D-13, CH-32): asks something or steers what Coach does next. */
export function CoachFollowUpChip({ label, onClick, disabled = false }: { label: string; onClick?: () => void; disabled?: boolean }) {
  return <button type="button" onClick={onClick} disabled={disabled} data-coach-follow-up
    className="inline-flex max-w-full items-center gap-1.5 rounded-full border-[1.5px] border-border bg-card py-2 pl-3 pr-3.5 text-left text-[13px] font-semibold leading-[18px] tracking-[-0.02em] text-foreground transition-colors hover:border-brand/60 hover:bg-brand-soft/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50">
    <Sparkle size={14} weight="fill" className="shrink-0 text-brand" aria-hidden="true" />
    <span className="min-w-0 truncate">{label}</span>
  </button>
}
