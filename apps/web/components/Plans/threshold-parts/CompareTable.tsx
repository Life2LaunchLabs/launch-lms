'use client'

import type { CSSProperties, ReactNode } from 'react'
import { planVars } from '@components/Goals/planColors'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'

export type CompareOption = {
  key: string
  title: string
  /** The option's plan color, for its head. */
  color?: string | null
  /** Its place in the learner's ranking, such as "1st". */
  rank?: string | null
}

/** A cell the option is missing while others have it: the comparison shows the gap and a way to fill it in (TR-22). */
export type CompareGap = { gap: string; onFill?: () => void }

export type CompareCell = ReactNode | CompareGap

export type CompareRow = { key: string; label: string; cells: CompareCell[] }

const isGap = (cell: CompareCell): cell is CompareGap => Boolean(cell && typeof cell === 'object' && 'gap' in (cell as object))

/** How an option fits one of the learner's values, as they rated it (TR-21). */
export type Fit = 'fits' | 'partly' | 'not'

export function FitChip({ fit }: { fit: Fit }) {
  const label = { fits: tr('plans.compare.fits', 'Fits'), partly: tr('plans.compare.partly', 'Partly'), not: tr('plans.compare.not', 'Doesn’t fit') }[fit]
  return <span className={cn('whitespace-nowrap rounded-[14px] px-2.5 py-[5px] text-xs font-semibold',
    fit === 'fits' ? 'bg-good-soft text-good' : fit === 'partly' ? 'bg-[color-mix(in_srgb,#d66e14_13%,hsl(var(--card)))] text-[#b25a0c] dark:text-[#ffb070]' : 'bg-muted text-muted-foreground')}>{label}</span>
}

/** One value and how the option fits it, as a line in the values row. */
export function FitLine({ value, fit }: { value: string; fit: Fit }) {
  return <span className="flex items-center justify-between gap-2"><span className="min-w-0 truncate text-[13px] font-medium text-foreground">{value}</span><FitChip fit={fit} /></span>
}

/**
 * D-42 Comparison table at a fork: one column per option, a row per question (what changes, money, getting in,
 * values, skills, gaps, notes). Gaps show what is missing with Fill in. Columns are 168 px or wider: on a phone
 * the table scrolls sideways, on a computer they share the width.
 */
export function CompareTable({ options, rows, className }: { options: CompareOption[]; rows: CompareRow[]; className?: string }) {
  const width: CSSProperties = { minWidth: `${options.length * 178}px` }
  const cell = 'px-[5px] align-top first:pl-0 last:pr-0'
  return <div className={cn('-mx-4 overflow-x-auto px-4 pb-1 [scrollbar-width:thin] focus-visible:outline-2 focus-visible:outline-brand', className)} role="region" aria-label={tr('plans.compare.table', 'Your options side by side')} tabIndex={0}>
    <table className="w-full table-fixed border-collapse" style={width}>
      <thead>
        <tr>
          {options.map((option) => <th key={option.key} scope="col" className={cn(cell, 'py-3')}>
            <span data-plan="" style={{ ...planVars(option.color), backgroundImage: 'linear-gradient(153deg, var(--plan-face), color-mix(in srgb, var(--plan-face) 55%, white))' }}
              className="flex h-[84px] flex-col items-start justify-between rounded-[14px] px-2.5 pt-2 pb-2.5 text-left">
              {option.rank ? <span className="rounded-[10px] bg-white px-[7px] py-0.5 text-[11px] font-bold text-[#10191e]">{option.rank}</span> : <span />}
              <span className="text-sm font-bold leading-tight text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.25)]">{option.title}</span>
            </span>
          </th>)}
        </tr>
      </thead>
      {rows.map((row) => <tbody key={row.key} className="border-t border-border">
        <tr><th scope="colgroup" colSpan={options.length} className="pt-3 pb-2 text-left text-xs font-bold text-muted-foreground">{row.label}</th></tr>
        <tr>
          {options.map((option, index) => {
            const value = row.cells[index]
            return <td key={option.key} className={cn(cell, 'pb-3 text-[13px] font-medium leading-snug text-foreground')}>
              {isGap(value)
                ? <span className="grid justify-items-start gap-1.5"><span>{value.gap}</span>{value.onFill ? <button type="button" onClick={value.onFill} aria-label={tr('plans.compare.fill_in_for', 'Fill in {{gap}} for {{option}}', { gap: value.gap, option: option.title })} className="rounded-[14px] bg-brand-soft px-2.5 py-[5px] text-xs font-semibold text-brand-ink focus-visible:outline-2 focus-visible:outline-brand">{tr('plans.compare.fill_in', 'Fill in')}</button> : null}</span>
                : value ?? <span className="text-muted-foreground">{tr('plans.compare.nothing', 'Nothing yet')}</span>}
            </td>
          })}
        </tr>
      </tbody>)}
    </table>
  </div>
}
