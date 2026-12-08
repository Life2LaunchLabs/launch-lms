'use client'

import { ArrowRight, DotsThreeVertical, Lightbulb, LockSimpleOpen, Plus } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { sectionTitle, thresholdVars, type ThresholdSection } from './sections'

/**
 * D-34 Unlock control, under the furthest open section: what the learner finished and the section it opens,
 * in that section's color (TR-03).
 */
export function UnlockControl({ section, line, onUnlock, className }: {
  /** The section it opens. */
  section: ThresholdSection
  /** What the learner finished, such as "You’ve checked in 6 times. Ready to dig in?" */
  line: string
  onUnlock?: () => void
  className?: string
}) {
  const title = tr('plans.threshold.unlock', 'Unlock {{section}}', { section: sectionTitle(section) })
  return <button type="button" onClick={onUnlock} data-th="" data-section={section}
    className={cn('flex w-full items-center gap-3 rounded-[20px] px-4 py-3.5 text-left text-white shadow-[0_6px_14px_color-mix(in_srgb,var(--th)_30%,transparent)] transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--th)]', className)}
    style={{ ...thresholdVars(section), backgroundImage: 'linear-gradient(90deg, var(--th), var(--th-to))' }}>
    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/[0.22]" aria-hidden="true"><LockSimpleOpen size={22} weight="bold" /></span>
    <span className="grid min-w-0 flex-1 gap-px">
      <span className="text-base font-extrabold leading-tight [text-shadow:0_1px_1px_rgba(0,0,0,0.12)]">{title}</span>
      <span className="text-xs font-medium leading-snug [text-shadow:0_1px_1px_rgba(0,0,0,0.12)]">{line}</span>
    </span>
    <ArrowRight size={20} weight="bold" aria-hidden="true" className="shrink-0" />
  </button>
}

/**
 * D-35 Threshold section header: the section's title (its method term) with its explainer, add and more actions on
 * one line. Leave out an action to hide it.
 */
export function SectionHeader({ section, onExplain, onAdd, addLabel, onMore, className }: {
  section: ThresholdSection
  /** Opens the section's explainer (D-40). */
  onExplain?: () => void
  onAdd?: () => void
  /** What add adds, such as "Add a question". */
  addLabel?: string
  onMore?: () => void
  className?: string
}) {
  const title = sectionTitle(section)
  const icon = 'flex size-[30px] shrink-0 items-center justify-center rounded-full transition-colors hover:bg-foreground/[0.06] focus-visible:outline-2 focus-visible:outline-[var(--th)]'
  return <div data-th="" style={thresholdVars(section)} className={cn('flex items-center gap-1', className)}>
    <h2 className="min-w-0 flex-1 truncate text-xl font-extrabold leading-tight text-foreground">{title}</h2>
    {onExplain ? <button type="button" onClick={onExplain} className={cn(icon, 'text-[var(--th-ink)]')} aria-label={tr('plans.threshold.what_is', 'What is {{section}}?', { section: title })}><Lightbulb size={22} weight="duotone" /></button> : null}
    {onAdd ? <button type="button" onClick={onAdd} className={cn(icon, 'text-foreground')} aria-label={addLabel || tr('plans.threshold.add', 'Add')}><Plus size={20} weight="bold" /></button> : null}
    {onMore ? <button type="button" onClick={onMore} className={cn(icon, 'text-foreground')} aria-label={tr('plans.threshold.more', 'More for {{section}}', { section: title })}><DotsThreeVertical size={22} weight="bold" /></button> : null}
  </div>
}

/** D-41 Locked sections list: a short vertical line of the names of sections not yet unlocked (TR-04). */
export function LockedSections({ sections, className }: { sections: ThresholdSection[]; className?: string }) {
  if (!sections.length) return null
  return <ol className={cn('grid', className)} aria-label={tr('plans.threshold.coming_up', 'Coming up')}>
    {sections.map((section) => <li key={section} className="flex h-[42px] gap-3.5">
      <span className="flex w-3 shrink-0 flex-col items-center" aria-hidden="true">
        <span className="size-3 rounded-full border-2 border-muted-foreground/40" />
        <span className="w-0.5 flex-1 bg-muted-foreground/25" />
      </span>
      <span className="-mt-[3px] text-sm font-bold text-muted-foreground/80">{sectionTitle(section)}</span>
    </li>)}
  </ol>
}
