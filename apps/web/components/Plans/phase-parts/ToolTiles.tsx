'use client'

import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { PHASE_BRAND } from './TodayParts'

const GOOD = 'hsl(var(--good))'
const ASK = 'hsl(var(--ask))'
const pct = (p?: { done: number; total: number }) => (p && p.total > 0 ? Math.min(100, Math.round((p.done / p.total) * 100)) : 0)

/**
 * A phase tool as a tile on the Tools tab (DEV-353): set up once, then an overview. Its own little object on top
 * (the art), then its name and a progress line with one fact. Two columns on phone and desktop, bigger on desktop.
 */
function ToolTile({ name, art, progress, line, color, onOpen, className, ink }: {
  name: string
  art: ReactNode
  progress?: { done: number; total: number }
  line?: string
  color: string
  onOpen?: () => void
  className?: string
  /** The text color, for a tile with its own paper (Notes). */
  ink?: string
}) {
  const label = line ? `${name}, ${line}` : progress ? tr('plans.planning.progress_label', '{{label}}, {{done}} of {{total}} done', { label: name, done: progress.done, total: progress.total }) : name
  return <button type="button" onClick={onOpen} data-tool={name} aria-label={label}
    className={cn('relative flex aspect-[160/190] min-w-0 flex-col overflow-hidden rounded-[20px] border border-border bg-card text-left transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 md:aspect-[322/250]', className)}
    style={{ outlineColor: PHASE_BRAND }}>
    <span className="relative min-h-0 flex-1" aria-hidden="true">{art}</span>
    <span className="grid gap-2 px-3.5 pb-3.5" aria-hidden="true">
      <span className="truncate text-[15px] font-bold leading-[1.2]" style={{ color: ink || 'hsl(var(--foreground))' }}>{name}</span>
      <span className="flex h-4 min-w-0 items-center gap-2">
        {progress ? <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-[3px] bg-muted"><span className="block h-full rounded-[3px]" style={{ width: `${Math.max(progress.done ? 0 : 3, pct(progress))}%`, background: color }} /></span> : null}
        {line ? <span className={cn('truncate text-[11px] font-semibold md:text-xs', progress ? 'shrink-0' : 'min-w-0')} style={{ color: ink ? `color-mix(in srgb,${ink} 75%,transparent)` : 'hsl(var(--muted-foreground))' }}>{line}</span> : null}
      </span>
    </span>
  </button>
}

/** Details: a calendar page with when the phase ends and where it is. Opens the details tray. */
export function DetailsTile({ month, year, place, progress, line, onOpen }: { month?: string; year?: string; place?: string; progress?: { done: number; total: number }; line?: string; onOpen?: () => void }) {
  return <ToolTile name={tr('plans.planning.details', 'Details')} color={PHASE_BRAND} progress={progress} line={line} onOpen={onOpen} art={<span className="absolute inset-0 flex items-start gap-2 p-3">
    <span className="grid w-[46%] max-w-[88px] -rotate-3 overflow-hidden rounded-xl bg-white text-center shadow-[0_6px_16px_rgb(0_0_0/0.25)]">
      <span className="truncate px-1 py-1 text-[9px] font-extrabold uppercase tracking-[0.04em] text-white" style={{ background: PHASE_BRAND }}>{month ? tr('plans.tools.ends', 'Ends {{month}}', { month }) : tr('plans.tools.no_dates', 'No dates')}</span>
      <span className="py-2.5 text-[22px] font-bold leading-none text-[#0a0d2c] md:text-[26px]">{year || '—'}</span>
    </span>
    {place ? <span className="line-clamp-3 min-w-0 flex-1 pt-6 text-[11px] font-semibold leading-[1.35] text-muted-foreground">{place}</span> : null}
  </span>} />
}

/** Budget: what's left each month, and the net month by month as a line. */
export function BudgetTile({ net, series, progress, line, onOpen }: { net?: string; series?: number[]; progress?: { done: number; total: number }; line?: string; onOpen?: () => void }) {
  const points = (series || []).slice(0, 24)
  const path = (() => {
    if (points.length < 2) return ''
    const lo = Math.min(...points), hi = Math.max(...points), span = hi - lo || 1
    return points.map((v, i) => `${(i / (points.length - 1)) * 100},${36 - ((v - lo) / span) * 28}`).join(' L')
  })()
  return <ToolTile name={tr('plans.planning.budget', 'Budget')} color={GOOD} progress={progress} line={line} onOpen={onOpen} art={<span className="absolute inset-0 grid content-start">
    <span className="px-3.5 pt-3.5">
      <span className={cn('block font-bold leading-[1.1]', net ? 'text-[22px] text-foreground md:text-2xl' : 'text-[17px] text-muted-foreground')}>{net || tr('plans.tools.no_budget', 'Not set')}</span>
      <span className="block text-[11px] font-semibold text-muted-foreground">{net ? tr('plans.tools.left_month', 'left / month') : tr('plans.tools.start_budget', 'Start a budget')}</span>
    </span>
    {path ? <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-[45%] w-full">
      <path d={`M${path} L100,40 L0,40 Z`} fill="color-mix(in srgb,hsl(var(--good)) 22%,transparent)" />
      <path d={`M${path}`} fill="none" stroke={GOOD} strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg> : null}
  </span>} />
}

/** Threshold: a valley line out of the phase, from where the learner is to where they're going. Opens the threshold. */
export function ThresholdTile({ caption, progress, line, onOpen }: { caption?: string; progress?: { done: number; total: number }; line?: string; onOpen?: () => void }) {
  const at = progress && progress.total ? progress.done / progress.total : 0
  // The dot sits along the valley as far as the threshold has come.
  const x = 6 + at * 88, y = 12 + Math.sin(Math.PI * at) * 30
  return <ToolTile name={tr('plans.planning.threshold', 'Threshold')} color={ASK} progress={progress} line={line} onOpen={onOpen} art={<span className="absolute inset-0">
    {caption ? <span className="absolute left-3.5 right-8 top-3 truncate text-[11px] font-semibold text-muted-foreground">{caption}</span> : null}
    <svg viewBox="0 0 100 60" preserveAspectRatio="none" className="absolute inset-x-2 bottom-1 top-7 h-[calc(100%-2rem)] w-[calc(100%-1rem)]">
      <path d="M6 12 C 30 12, 30 42, 50 42 S 72 12, 94 12" fill="none" stroke={ASK} strokeWidth="2" strokeDasharray="1 5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <ellipse cx={x} cy={y} rx="3.2" ry="5" fill={ASK} />
    </svg>
  </span>} />
}

/** Notes: a yellow sticky with the newest note. */
export function NotesTile({ note, line, onOpen }: { note?: string; line?: string; onOpen?: () => void }) {
  return <ToolTile name={tr('plans.planning.notes', 'Notes')} color="#4a330a" ink="#2b1d05" line={line} onOpen={onOpen} className="border-[#f2d77e] bg-[#ffe27a]" art={<span className="absolute inset-0 p-3.5">
    <span className="absolute right-0 top-0 size-5 bg-[#f1c94a] [clip-path:polygon(0_0,100%_100%,0_100%)]" />
    <span className="line-clamp-5 text-[13px] font-medium leading-[1.35] text-[#2b1d05]">{note || tr('plans.tools.add_note', 'Write down what you want to remember about this phase.')}</span>
  </span>} />
}

/** The tiles in two columns, on phone and desktop. */
export function ToolTiles({ children, intro }: { children: ReactNode; intro?: string }) {
  return <div className="grid gap-3">
    <p className="text-[13px] font-medium leading-[1.4] text-muted-foreground">{intro ?? tr('plans.tools.intro', 'Set these up when you want. After that they show the gist here.')}</p>
    <div className="grid grid-cols-2 gap-3 md:gap-4">{children}</div>
  </div>
}
