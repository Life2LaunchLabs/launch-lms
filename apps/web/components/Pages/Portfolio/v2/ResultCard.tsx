'use client'

import React from 'react'
import { EyeOff } from 'lucide-react'

import { INTEREST_QUIZ, PICTURE_SORT, RESULT_KINDS } from './ResultDialog'
import { ResultPicture } from './ResultView'
import { templateOf } from './resultTemplates'
import type { PortfolioResult } from '../portfolioTypes'

import { tr } from '@/lib/tr'

// One result as a card, drawn the way its test shows it (the RIASEC web, the pathway's bars, the type, the top
// five, skill chips). The same card on What I'm like, on the portfolio's What I'm like tile, and on the last page
// of a built-in activity before it's saved.

const SOURCES: Record<string, string> = { get [INTEREST_QUIZ]() { return tr('lit.portfolio_results_page.from_the_interest_quiz', 'From the interest quiz') }, get [PICTURE_SORT]() { return tr('lit.portfolio_results_page.from_the_picture_sort', 'From the picture sort') }, get pathway_profiler() { return tr('lit.portfolio_results_page.from_the_pathway_profiler', 'From the pathway profiler') }, get manual() { return tr('lit.portfolio_results_page.added_by_you', 'Added by you') }, get plan() { return tr('lit.portfolio_results_page.from_a_plan', 'From a plan') }, get import() { return tr('lit.portfolio_results_page.imported', 'Imported') }, get cis() { return tr('lit.portfolio_results_page.from_oregon_cis', 'From Oregon CIS') }, get linkedin() { return tr('lit.portfolio_results_page.from_linkedin', 'From LinkedIn') }, get resume() { return tr('lit.portfolio_results_page.from_your_r_sum', 'From your résumé') } }
const month = (value?: string | null) => value ? new Date(`${value.slice(0, 7)}-01T12:00:00`).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }) : ''

type ResultShown = Pick<PortfolioResult, 'kind' | 'name' | 'summary' | 'data' | 'source' | 'taken_on' | 'visibility'>

export function ResultCard({ result, controls, onOpen, fresh = false, as: Tag = 'li' }: {
  result: ResultShown; controls?: React.ReactNode; onOpen?: () => void; fresh?: boolean; as?: 'li' | 'div'
}) {
  const template = templateOf(result)
  const kind = result.kind === 'pathway' ? tr('portfolio.pathway.pathway', 'Pathway') : RESULT_KINDS.find((item) => item.value === result.kind)?.label || ''
  const hidden = result.visibility === 'private'
  const same = result.summary === String(result.data?.type ?? '') || template?.input === 'chips'
  const body = <>
    <ResultPicture result={result} />
    {same ? null : <b className="text-[15px] font-extrabold leading-snug">{result.summary || result.name}</b>}
  </>
  const panel = `grid min-w-0 justify-items-center gap-3 rounded-2xl bg-muted/50 p-4 text-center ${hidden ? 'opacity-55' : ''}`
  return <Tag className={`group/row relative grid h-full min-w-0 content-start gap-3 rounded-3xl border-2 bg-card p-5 text-left shadow-[0_4px_0_hsl(var(--border))] ${fresh ? 'border-brand' : 'border-border'}`} data-result-card data-new={fresh || undefined}>
    {fresh ? <span className="absolute -top-3 left-5 rounded-full bg-brand px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-white">{tr('portfolio.pathway.new', 'New')}</span> : null}
    <div className="flex min-w-0 items-start gap-2">
      <span className={`min-w-0 flex-1 ${hidden ? 'opacity-55' : ''}`}>
        <small className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">{kind || tr('portfolio.portfolio_results_page.result', 'Result')}{hidden && !controls ? <EyeOff className="h-3 w-3" aria-label={tr('portfolio.portfolio_tiles.hidden_from_visitors', 'Hidden from visitors')} /> : null}</small>
        <b className="block truncate text-[17px] font-extrabold">{result.name}</b>
      </span>
      {controls}
    </div>
    {onOpen ? <button type="button" onClick={onOpen} aria-label={`Open ${result.name}`} className={`${panel} transition hover:bg-muted`}>{body}</button> : <div className={panel}>{body}</div>}
    <small className="text-xs font-semibold text-muted-foreground">{[SOURCES[result.source] || '', month(result.taken_on)].filter(Boolean).join(' · ')}</small>
  </Tag>
}
