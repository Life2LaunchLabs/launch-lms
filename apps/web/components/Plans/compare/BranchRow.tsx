'use client'

/* eslint-disable no-unused-vars -- parameter names in function types */
import React from 'react'
import { ArrowElbowDownRight, DotsThreeVertical, Plus, Scales, X } from '@phosphor-icons/react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@components/ui/dropdown-menu'
import { BranchMarker, type ThresholdSection } from '@components/Plans/threshold-parts'
import { PLAN_COLORS, planVars } from '@components/Goals/planColors'
import type { Phase } from '@services/life/life'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'

/** An option's color at a fork: by its place in the learner's ranking, the same on the map and in Compare. */
export const optionColor = (index: number) => PLAN_COLORS[(index * 3 + 1) % PLAN_COLORS.length]

/** Wide enough to show Compare beside the map (TR-21): a computer, not a phone or a narrow window. */
export function useBeside(): boolean {
  const [beside, setBeside] = React.useState(false)
  React.useEffect(() => {
    const query = window.matchMedia('(min-width: 1180px)')
    const update = () => setBeside(query.matches)
    update(); query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return beside
}

/**
 * A threshold on the map (TR-20), on one line beside its diamond: the threshold's gauge when it is open (only out of
 * the phase the learner is in), then Compare, a new option and the menu that holds skips. The next phases hang under
 * it as cards to swipe through; the dots at the end say which one is showing and pick another. `chip` keeps the
 * map's drag-and-drop marks on each dot.
 */
export function ThresholdLine({ bandKey, label, options, shown, isSkip, chip, section, onOpenThreshold, onShow, onCompare, onAdd, onAddSkip, onRemoveSkip }: {
  bandKey: string
  label: string
  /** The next phases: one, or the options at a fork. */
  options: Phase[]
  shown?: Phase
  isSkip: (p: Phase) => boolean
  chip?: (p: Phase) => Record<string, unknown>
  /** The furthest section open, when the threshold is open; none for a threshold further down the map. */
  section?: ThresholdSection | null
  onOpenThreshold?: () => void
  onShow?: (id: string) => void
  onCompare: () => void
  onAdd: () => void
  onAddSkip?: () => void
  onRemoveSkip?: () => void
}) {
  const ranks = [...options].filter((p) => !isSkip(p)).sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99))
  const icon = 'grid size-10 shrink-0 place-items-center rounded-full border border-border bg-card text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-brand'
  return <div data-band-key={bandKey} className="flex min-h-12 min-w-0 items-center gap-1.5 rounded-[18px] py-1 transition-colors data-[hot]:bg-foreground/10">
    {section ? <BranchMarker section={section} onOpen={onOpenThreshold} compact className="mr-0.5" /> : null}
    {ranks.length > 1 ? <button type="button" className={icon} onClick={onCompare} aria-label={tr('plans.branch.compare_label', 'Compare the options after this')} title={tr('plans.branch.compare', 'Compare')}><Scales size={18} aria-hidden="true" /></button> : null}
    <button type="button" className={icon} onClick={onAdd} aria-label={tr('plans.branch.add_option', 'Add an option')} title={tr('plans.branch.add_option', 'Add an option')}><Plus size={16} weight="bold" aria-hidden="true" /></button>
    {onAddSkip || onRemoveSkip ? <DropdownMenu>
      <DropdownMenuTrigger asChild><button type="button" aria-label={tr('goals.plan_map.more_for_tolowercase', 'More for {{toLowerCase}}', { toLowerCase: label.toLowerCase() })} className="grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand"><DotsThreeVertical size={20} weight="bold" aria-hidden="true" /></button></DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {onAddSkip ? <DropdownMenuItem onSelect={onAddSkip}><ArrowElbowDownRight size={15} aria-hidden="true" />{tr('goals.plan_map.add_a_skip', 'Add a skip')}</DropdownMenuItem> : null}
        {onRemoveSkip ? <DropdownMenuItem onSelect={onRemoveSkip}><X size={15} aria-hidden="true" />{tr('goals.plan_map.remove_the_skip', 'Remove the skip')}</DropdownMenuItem> : null}
      </DropdownMenuContent>
    </DropdownMenu> : null}
    {options.length > 1 && shown && onShow ? <div role="tablist" aria-label={label} className="ml-auto flex shrink-0 items-center">
      {options.map((p) => {
        const on = p === shown, skip = isSkip(p), at = ranks.indexOf(p)
        return <button key={p.id} type="button" role="tab" aria-selected={on} aria-label={skip ? tr('goals.plan_map.skip', 'Skip') : p.title} title={skip ? tr('goals.plan_map.skip', 'Skip') : p.title} onClick={() => onShow(p.id)} {...chip?.(p)}
          className="group grid h-10 min-w-6 place-items-center px-1 focus-visible:outline-2 focus-visible:outline-brand data-[ins=l]:shadow-[-3px_0_0_0_hsl(var(--foreground))] data-[ins=r]:shadow-[3px_0_0_0_hsl(var(--foreground))]">
          <span style={skip ? undefined : planVars(optionColor(at))} className={cn('block h-2.5 rounded-full transition-[width,background-color]', on ? 'w-6' : 'w-2.5',
            skip ? 'border-2 border-dashed border-muted-foreground/60' : on ? 'bg-[var(--plan-face)]' : 'bg-muted-foreground/40 group-hover:bg-muted-foreground/70')} />
        </button>
      })}
    </div> : null}
  </div>
}
