'use client'
/* eslint-disable no-unused-vars -- parameter names in function types */

import React from 'react'
import { ChevronRight } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@components/ui/dialog'
import { PlanningCard } from '@components/Plans/phase-parts/PlanningCard'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { inRow, plannedCount, type AreaKey, type AreaState } from './areas'

/** Bottom sheet on a phone, a centred dialog on a computer. */
export const sheetLook = 'bottom-0 top-auto max-h-[88dvh] translate-y-0 overflow-y-auto rounded-t-[28px] bg-background p-5 sm:bottom-auto sm:top-[50%] sm:translate-y-[-50%] sm:rounded-2xl'

const Cards = ({ areas, onOpen, className }: { areas: AreaState[]; onOpen: (area: AreaKey) => void; className?: string }) => <ul className={className}>
  {areas.map((item) => <li key={item.area} className="shrink-0"><PlanningCard area={item.area} progress={item.planned ? undefined : item.progress} line={item.line} onOpen={() => onOpen(item.area)} /></li>)}
</ul>

/**
 * "Plan this phase", above the goals (PH-11): Details, Budget, What's next and Resources as one-size cards. On a
 * phone the row scrolls sideways and See all shows every area at once; on a computer they all fit in one row (PH-14).
 */
export default function PlanThisPhase({ areas, title, when, onOpen }: { areas: AreaState[]; title: string; when?: string; onOpen: (area: AreaKey) => void }) {
  const [all, setAll] = React.useState(false)
  const count = plannedCount(areas)
  const doneText = tr('plans.planning.done_of', '{{done}} of {{total}} done', count)
  return <section aria-labelledby="plan-this-phase" data-planning className="grid gap-2.5">
    <div className="flex items-center justify-between gap-2 px-0.5">
      <h2 id="plan-this-phase" className="text-xs font-extrabold uppercase tracking-[0.06em] text-muted-foreground">{tr('plans.planning.plan_this_phase', 'Plan this phase')}</h2>
      <button type="button" onClick={() => setAll(true)} className="inline-flex items-center gap-0.5 text-sm font-bold text-[var(--org-primary-color)] md:hidden">{tr('plans.planning.see_all', 'See all')}<ChevronRight size={16} aria-hidden="true" /></button>
      <span className="hidden text-xs font-bold text-muted-foreground md:block">{doneText}</span>
    </div>
    <Cards areas={inRow(areas)} onOpen={onOpen} className="-mx-6 flex snap-x scroll-px-6 gap-2.5 overflow-x-auto px-6 pb-1.5 pt-0.5 md:mx-0 md:overflow-visible md:px-0.5 [&>li]:snap-start" />
    <Dialog open={all} onOpenChange={setAll}>
      <DialogContent className={cn(sheetLook, 'max-w-[420px] gap-4')}>
        <div className="grid gap-0.5 pr-10">
          <DialogTitle className="text-2xl font-extrabold">{tr('plans.planning.plan_title', 'Plan {{title}}', { title: title.charAt(0).toLowerCase() + title.slice(1) })}</DialogTitle>
          <DialogDescription className="font-semibold">{[doneText, when].filter(Boolean).join(' · ')}</DialogDescription>
        </div>
        <Cards areas={areas} onOpen={(area) => { setAll(false); onOpen(area) }} className="grid grid-cols-[repeat(auto-fill,110px)] justify-center gap-2.5 sm:justify-start" />
      </DialogContent>
    </Dialog>
  </section>
}
