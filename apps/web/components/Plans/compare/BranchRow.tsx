'use client'

/* eslint-disable no-unused-vars -- parameter names in function types */
import React from 'react'
import { ArrowElbowDownRight, CaretRight, DotsThreeVertical, Plus, Scales, X } from '@phosphor-icons/react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@components/ui/dropdown-menu'
import { type ThresholdSection } from '@components/Plans/threshold-parts'
import { THRESHOLD_SECTIONS, sectionTitle } from '@components/Plans/threshold-parts/sections'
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

/**
 * The options at a fork as a row of tiles in the learner's ranking, beside the map's diamond, the one shown below
 * outlined: tap one or swipe the cards to change it. Nothing else goes on this row (the actions sit under it).
 * `chip` keeps the map's drag-and-drop marks on each tile.
 */
export function OptionTiles({ bandKey, label, options, shown, isSkip, chip, onShow }: {
  bandKey: string
  label: string
  options: Phase[]
  shown: Phase
  isSkip: (p: Phase) => boolean
  chip: (p: Phase) => Record<string, unknown>
  onShow: (id: string) => void
}) {
  const ranks = [...options].filter((p) => !isSkip(p)).sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99))
  return <div data-band-key={bandKey} className="rounded-[18px] py-1 transition-colors data-[hot]:bg-foreground/10">
    <div role="tablist" aria-label={label} className="-m-1 flex min-w-0 gap-2 overflow-x-auto p-1 [scrollbar-width:none]"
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
  </div>
}

/** Under a fork's tiles: Compare (ranking happens there), a new option, and the menu that holds skips. */
export function OptionActions({ label, options, isSkip, onCompare, onAdd, onAddSkip, onRemoveSkip }: {
  label: string
  options: Phase[]
  isSkip: (p: Phase) => boolean
  onCompare: () => void
  onAdd: () => void
  onAddSkip?: () => void
  onRemoveSkip?: () => void
}) {
  const real = options.filter((p) => !isSkip(p)).length
  const btn = 'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-bold text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand'
  return <div className="flex flex-wrap items-center gap-0.5 pb-1">
    {real > 1 ? <button type="button" className={btn} onClick={onCompare}><Scales size={17} aria-hidden="true" />{tr('plans.branch.compare', 'Compare')}</button> : null}
    <button type="button" className={btn} onClick={onAdd}><Plus size={14} weight="bold" aria-hidden="true" />{tr('plans.branch.option', 'Option')}</button>
    {onAddSkip || onRemoveSkip ? <DropdownMenu>
      <DropdownMenuTrigger asChild><button type="button" aria-label={tr('goals.plan_map.more_for_tolowercase', 'More for {{toLowerCase}}', { toLowerCase: label.toLowerCase() })} className={cn(btn, 'w-9 justify-center px-0')}><DotsThreeVertical size={18} weight="bold" aria-hidden="true" /></button></DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {onAddSkip ? <DropdownMenuItem onSelect={onAddSkip}><ArrowElbowDownRight size={15} aria-hidden="true" />{tr('goals.plan_map.add_a_skip', 'Add a skip')}</DropdownMenuItem> : null}
        {onRemoveSkip ? <DropdownMenuItem onSelect={onRemoveSkip}><X size={15} aria-hidden="true" />{tr('goals.plan_map.remove_the_skip', 'Remove the skip')}</DropdownMenuItem> : null}
      </DropdownMenuContent>
    </DropdownMenu> : null}
  </div>
}

/**
 * TR-20: the threshold out of the phase the learner is in, as a tray hanging off that phase's card: the section
 * they are in and its progress. Its light accent color also runs round the card's sides and top (see the map's
 * PhaseCard, TRAY_TINT), which marks the phase they're in. It opens the threshold.
 */
export function ThresholdTray({ section, onOpen }: { section: ThresholdSection; onOpen: () => void }) {
  const at = THRESHOLD_SECTIONS.indexOf(section) + 1, total = THRESHOLD_SECTIONS.length
  const name = sectionTitle(section)
  return <button type="button" onClick={onOpen} aria-label={tr('plans.threshold.marker_label', 'Threshold, {{section}}, section {{at}} of {{total}}. Open the threshold', { section: name, at, total })}
    className="flex h-11 w-full items-center gap-2.5 px-3.5 text-left text-foreground focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-brand">
    <span className="text-[13px] font-extrabold" aria-hidden="true">{tr('plans.threshold.title', 'Threshold')}</span>
    <span className="min-w-0 truncate text-[13px] font-semibold text-muted-foreground" aria-hidden="true">{name}</span>
    <span className="ml-auto flex h-1.5 w-16 shrink-0 overflow-hidden rounded-[3px] bg-foreground/15" aria-hidden="true"><span className="h-full bg-[var(--org-primary-color)]" style={{ width: `${(at / total) * 100}%` }} /></span>
    <span className="whitespace-nowrap text-xs font-bold" aria-hidden="true">{tr('plans.threshold.counter', '{{at}} of {{total}}', { at, total })}</span>
    <CaretRight size={14} weight="bold" aria-hidden="true" />
  </button>
}

/** The threshold tray's light accent, behind the phase card it hangs off. */
export const TRAY_TINT = 'color-mix(in srgb, var(--org-primary-color) 24%, hsl(var(--card)))'
