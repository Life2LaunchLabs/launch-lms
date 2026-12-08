'use client'

import { planVars } from '@components/Goals/planColors'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'

/** The planning areas of a phase (D-29, PH-11 to PH-13). */
export type PlanningArea = 'details' | 'budget' | 'next' | 'resources' | 'notes'

// Each area keeps one color from the plan palette, so its card reads the same on every phase page.
const AREA_COLOR: Record<Exclude<PlanningArea, 'notes'>, string> = { details: 'teal', budget: 'lime', next: 'violet', resources: 'sky' }
const LINE = 'var(--plan-accent)'
const FAINT = 'hsl(var(--edge))'

const areaLabel = (area: PlanningArea) => ({
  details: tr('plans.planning.details', 'Details'), budget: tr('plans.planning.budget', 'Budget'), next: tr('plans.planning.threshold', 'Threshold'),
  resources: tr('plans.planning.resources', 'Resources'), notes: tr('plans.planning.notes', 'Notes'),
})[area]

function Marks({ area, note }: { area: PlanningArea; note?: string }) {
  if (area === 'notes') return <p className="line-clamp-3 text-[9px] font-semibold leading-[1.35] text-[#7a5a1c]">{note}</p>
  if (area === 'budget') return <svg width="80" height="28" viewBox="0 0 80 28" fill="none" aria-hidden="true"><path d="M1 24 9 19l8 3 9-9 8 4 10-9 9 3 9-7 12-3" stroke={LINE} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
  if (area === 'next') return <svg width="86" height="20" viewBox="0 0 86 20" fill="none" aria-hidden="true"><circle cx="5" cy="10" r="4" fill={FAINT} /><path d="M13 10h22" stroke={FAINT} strokeWidth="2" strokeDasharray="3 3" /><circle cx="43" cy="10" r="4" fill={FAINT} /><path d="M51 10h16" stroke={FAINT} strokeWidth="2" strokeDasharray="3 3" /><circle cx="76" cy="10" r="7" stroke={LINE} strokeWidth="2.5" /></svg>
  if (area === 'resources') return <span className="grid gap-1.5" aria-hidden="true"><span className="flex h-4 w-[72px] items-center rounded-full border-[1.5px] px-1" style={{ borderColor: FAINT }}><span className="h-2 w-2 rounded-full border-[1.5px]" style={{ borderColor: LINE }} /></span><span className="h-[5px] w-[52px] rounded-full bg-muted" /><span className="h-[5px] w-9 rounded-full bg-muted" /></span>
  return <span className="grid grid-cols-[18px_1fr] items-center gap-x-2 gap-y-1.5" aria-hidden="true"><span className="h-[18px] w-[18px] rounded-full" style={{ background: LINE }} /><span className="grid gap-1"><span className="h-[5px] w-10 rounded-full" style={{ background: FAINT }} /><span className="h-[5px] w-[26px] rounded-full bg-muted" /></span><span className="col-span-2 h-[5px] w-[58px] rounded-full bg-muted" /></span>
}

/**
 * D-29 Phase planning card: one size, for Details, Budget, Threshold, Resources and Notes. While planning it
 * shows progress (done of total); once planned it shows one line of what came of it. Resources and Notes never
 * have a bar, only a line.
 */
export function PlanningCard({ area, progress, line, note, onOpen, className }: {
  area: PlanningArea
  /** Planning: how far along. Left out once planned. */
  progress?: { done: number; total: number }
  /** Planned (or for Resources and Notes): one line, such as +$310/mo, College, 3 new, 2 notes. */
  line?: string
  /** Notes: the newest note's start, shown on the card. */
  note?: string
  onOpen?: () => void
  className?: string
}) {
  const label = areaLabel(area)
  const notes = area === 'notes'
  const bar = progress && area !== 'resources' && !notes
  const share = bar ? Math.min(100, Math.round((progress.done / Math.max(1, progress.total)) * 100)) : 0
  return <button type="button" onClick={onOpen} data-plan={notes ? undefined : ''} data-area={area} style={notes ? undefined : planVars(AREA_COLOR[area as Exclude<PlanningArea, 'notes'>])}
    aria-label={bar ? tr('plans.planning.progress_label', '{{label}}, {{done}} of {{total}} done', { label, done: progress.done, total: progress.total }) : line ? `${label}, ${line}` : label}
    className={cn('flex h-[110px] w-[110px] shrink-0 flex-col justify-between rounded-[18px] border p-3 text-left shadow-[0_2px_6px_rgba(15,26,36,0.06)] transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
      notes ? 'border-[#f2d77e] bg-[#fce7a0]' : 'border-border bg-card', className)}>
    <span className="block h-9 overflow-hidden"><Marks area={area} note={note} /></span>
    <span className="grid gap-[5px]" aria-hidden="true">
      <span className={cn('truncate text-sm font-extrabold leading-[1.2]', notes ? 'text-[#4a330a]' : 'text-foreground')}>{label}</span>
      {bar
        ? <span className="flex items-center gap-1.5"><span className="h-[5px] flex-1 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full" style={{ width: `${share}%`, background: LINE }} /></span><span className="text-[11px] font-extrabold leading-[1.3] text-muted-foreground">{progress.done}/{progress.total}</span></span>
        : <span className={cn('truncate text-xs font-extrabold leading-[1.2]', notes ? 'text-[#8a600f]' : '')} style={notes ? undefined : { color: LINE }}>{line}</span>}
    </span>
  </button>
}
