'use client'

import React from 'react'

import { PathwayResult } from '@components/Pages/Portfolio/v2/pathway/PathwayFlow'
import { tr } from '@/lib/tr'

// The last page of a built-in activity (C-7, C-8): the result its answers make, scored by the API as the portfolio
// scores it (`assessment.preview` in the run's render variables). Finishing the activity saves it to the portfolio.

const TYPE_COLORS: Record<string, string> = { R: '#3b82f6', I: '#14b8a6', A: '#f59e0b', S: '#ec4899', E: '#8b5cf6', C: '#64748b' }

export function AssessmentResult({ preview }: { preview: any }) {
  if (!preview) return <p className="text-sm font-semibold text-muted-foreground">{tr('learning.assessment.answer_all', 'Answer every page to see your result.')}</p>
  const saved = <p className="text-sm font-semibold text-muted-foreground">{tr('learning.assessment.save_puts', 'Saving puts it on your portfolio under What I’m like.')}</p>
  if (preview.kind === 'pathway') {
    return <PathwayResult profiler={{ pathways: preview.pathways, min: preview.min, max: preview.max } as any}
      shown={{ pathway: preview.pathway, also: preview.also, scores: preview.scores, top_cards: preview.top_cards || [] }}>{saved}</PathwayResult>
  }
  const span = Math.max(1, preview.max - preview.min)
  return <section className="grid gap-5 rounded-3xl border border-border bg-card p-5 sm:p-7" data-assessment-result="interests">
    <div className="grid gap-1.5">
      <small className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">{tr('learning.assessment.your_top', 'Your top interests')}</small>
      <h2 className="text-[clamp(24px,5vw,34px)] font-black leading-tight">{(preview.top || []).map((item: any) => item.label).join(' · ')}</h2>
    </div>
    <div className="grid w-full gap-2" role="list">{(preview.types || []).map((item: any) => {
      const value = Number(preview.scores?.[item.key] || 0)
      return <div key={item.key} role="listitem" aria-label={`${item.label} ${value} of ${preview.max}`} className="grid grid-cols-[6.5rem_minmax(0,1fr)_2rem] items-center gap-2 text-[13px] font-bold">
        <span className="truncate text-muted-foreground">{item.label}</span>
        <span className="h-2.5 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full" style={{ width: `${Math.max(4, Math.round(((value - preview.min) / span) * 100))}%`, background: TYPE_COLORS[item.key] }} /></span>
        <span className="text-right tabular-nums text-muted-foreground">{value}</span>
      </div>
    })}</div>
    {saved}
  </section>
}
