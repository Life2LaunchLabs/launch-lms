'use client'

/* eslint-disable no-unused-vars -- parameter names in function types */
import React from 'react'
import { ArrowElbowDownRight, DotsThreeVertical, Plus, Scales, X } from '@phosphor-icons/react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@components/ui/dropdown-menu'
import { BranchMarker, type ThresholdSection } from '@components/Plans/threshold-parts'
import { ordinal } from '@components/Plans/threshold/thresholdModel'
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

/** TR-20: where a phase's next options branch, the threshold marker and the line under it. */
export function BranchPoint({ section, leaving, onOpen }: { section: ThresholdSection; leaving: string; onOpen: () => void }) {
  return <div className="grid justify-items-start gap-1.5 py-2">
    <BranchMarker section={section} onOpen={onOpen} />
    <p className="text-[13px] text-muted-foreground">{tr('plans.branch.leaving', 'Leaving {{phase}}. Your options branch from here.', { phase: leaving.charAt(0).toLowerCase() + leaving.slice(1) })}</p>
  </div>
}

/**
 * The options at a fork as tiles in the learner's ranking, the one shown on the map outlined, with Compare, Rank
 * and a new option. `chip` keeps the map's drag-and-drop marks on each tile; the menu holds skips.
 */
export function OptionTiles({ bandKey, label, options, shown, isSkip, chip, onShow, onCompare, onRank, onAdd, onAddSkip, onRemoveSkip }: {
  bandKey: string
  label: string
  options: Phase[]
  shown: Phase
  isSkip: (p: Phase) => boolean
  chip: (p: Phase) => Record<string, unknown>
  onShow: (id: string) => void
  onCompare: () => void
  onRank: () => void
  onAdd: () => void
  onAddSkip?: () => void
  onRemoveSkip?: () => void
}) {
  const ranks = [...options].filter((p) => !isSkip(p)).sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99))
  const btn = 'inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-sm font-bold hover:bg-muted focus-visible:outline-2 focus-visible:outline-brand'
  return <div data-band-key={bandKey} className="grid gap-2.5 rounded-[18px] py-1 transition-colors data-[hot]:bg-foreground/10">
    <div role="tablist" aria-label={label} className="-my-1 flex min-w-0 gap-2 overflow-x-auto py-1 [scrollbar-width:none]"
      ref={(el) => { const c = el?.querySelector<HTMLElement>('[aria-selected="true"]'); if (el && c && (c.offsetLeft < el.scrollLeft || c.offsetLeft + c.offsetWidth > el.scrollLeft + el.clientWidth)) el.scrollTo({ left: c.offsetLeft - 8, behavior: 'smooth' }) }}>
      {options.map((p) => {
        const skip = isSkip(p), at = ranks.indexOf(p)
        return <button key={p.id} type="button" role="tab" aria-selected={p === shown} onClick={() => onShow(p.id)} {...chip(p)}
          style={skip ? undefined : { ...planVars(optionColor(at)), backgroundImage: 'linear-gradient(153deg, var(--plan-face), color-mix(in srgb, var(--plan-face) 55%, white))' }}
          className={cn('flex h-[98px] w-[98px] shrink-0 flex-col items-start justify-between rounded-[16px] p-2.5 text-left transition-shadow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
            'data-[ins=l]:!shadow-[-7px_0_0_-3px_hsl(var(--foreground))] data-[ins=r]:!shadow-[7px_0_0_-3px_hsl(var(--foreground))]',
            p === shown && 'shadow-[0_0_0_3px_hsl(var(--foreground))]', skip && 'border-2 border-dashed border-border bg-transparent')}>
          {!skip && ranks.length > 1 ? <span className="rounded-[10px] bg-white px-[7px] py-0.5 text-[11px] font-bold text-[#10191e]">{ordinal(at + 1)}</span> : <span />}
          <span className={cn('line-clamp-3 text-[13px] font-bold leading-tight', skip ? 'text-muted-foreground' : 'text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.25)]')}>{skip ? tr('goals.plan_map.skip', 'Skip') : p.title}</span>
        </button>
      })}
    </div>
    <div className="flex flex-wrap items-center gap-1.5">
      {ranks.length > 1 ? <button type="button" className={btn} onClick={onCompare}><Scales size={18} aria-hidden="true" />{tr('plans.branch.compare', 'Compare')}</button> : null}
      {ranks.length > 1 ? <button type="button" className={btn} onClick={onRank}>{tr('plans.branch.rank', 'Rank')}</button> : null}
      <button type="button" className={btn} onClick={onAdd}><Plus size={14} weight="bold" aria-hidden="true" />{tr('plans.branch.option', 'Option')}</button>
      {onAddSkip || onRemoveSkip ? <DropdownMenu>
        <DropdownMenuTrigger asChild><button type="button" aria-label={tr('goals.plan_map.more_for_tolowercase', 'More for {{toLowerCase}}', { toLowerCase: label.toLowerCase() })} className="grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand"><DotsThreeVertical size={20} weight="bold" aria-hidden="true" /></button></DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {onAddSkip ? <DropdownMenuItem onSelect={onAddSkip}><ArrowElbowDownRight size={15} aria-hidden="true" />{tr('goals.plan_map.add_a_skip', 'Add a skip')}</DropdownMenuItem> : null}
          {onRemoveSkip ? <DropdownMenuItem onSelect={onRemoveSkip}><X size={15} aria-hidden="true" />{tr('goals.plan_map.remove_the_skip', 'Remove the skip')}</DropdownMenuItem> : null}
        </DropdownMenuContent>
      </DropdownMenu> : null}
    </div>
  </div>
}
