'use client'

import type { ReactNode } from 'react'
import { CaretLeft } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { PLAN_FACE, PLAN_FACE_INK } from './planShades'

/** The round, see-through button the plan header holds on either side; the plan switcher uses it too. */
export const PLAN_HEADER_BUTTON = 'grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/[0.22] transition-colors hover:bg-white/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current'

/**
 * D-33 Plan header: a band in the plan's color with soft round shapes, the phase name small over the goal's title,
 * a round back-to-phase button on the left and a slot on the right for the plan switcher. The plan's progress runs as a
 * thin line along its bottom edge: a faint white track, the done part solid white. 104 high on phones, 112 on wider
 * screens, across the column it heads. The goal page pins it while the path scrolls under it.
 */
export function PlanHeader({ eyebrow, title, onBack, backLabel, end, progress, className, children }: {
  /** The phase the goal sits in, shown small over the title. */
  eyebrow?: string
  title: ReactNode
  onBack?: () => void
  /** What the back button says to a screen reader: where it goes. */
  backLabel?: string
  /** The round button on the right, usually the plan switcher. */
  end?: ReactNode
  /** Steps done of all steps, drawn as the line along the bottom edge. Left out, no line. */
  progress?: { done: number; total: number }
  className?: string
  /** A row under the title, like a personal goal's Why it matters and By when chips. The band grows to hold it. */
  children?: ReactNode
}) {
  const percent = progress && progress.total > 0 ? Math.min(100, Math.round((progress.done * 100) / progress.total)) : 0
  return <header data-plan-header="" className={cn('relative isolate flex flex-col justify-center overflow-hidden px-4 sm:px-6', children ? 'min-h-[104px] gap-3 pb-5 pt-6 sm:min-h-[112px]' : 'h-[104px] sm:h-[112px]', className)} style={{ background: PLAN_FACE, color: PLAN_FACE_INK }}>
    <span aria-hidden="true" className="pointer-events-none absolute -right-4 -top-[115px] -z-10 size-[150px] rounded-full bg-white opacity-[0.14]" />
    <span aria-hidden="true" className="pointer-events-none absolute -left-[105px] top-[19px] -z-10 size-[110px] rounded-full bg-white opacity-10" />
    <span aria-hidden="true" className="pointer-events-none absolute left-[56%] top-[63px] -z-10 size-[46px] rounded-full bg-white opacity-[0.12]" />
    <div className="flex items-center gap-3">
      {onBack ? <button type="button" onClick={onBack} aria-label={backLabel || tr('plans.plan_header.back', 'Back')} className={PLAN_HEADER_BUTTON}><CaretLeft size={24} weight="bold" aria-hidden="true" /></button> : <span className="w-10 shrink-0" />}
      <div className="grid min-w-0 flex-1 justify-items-center gap-1 text-center">
        {eyebrow ? <p className="max-w-full truncate text-[11px] font-bold uppercase leading-none tracking-[0.11em] opacity-85">{eyebrow}</p> : null}
        <h1 className="line-clamp-2 text-lg font-bold leading-[1.2] tracking-[-0.01em]">{title}</h1>
      </div>
      {end || <span className="w-10 shrink-0" />}
    </div>
    {children}
    {progress ? <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}
      aria-label={tr('plans.plan_header.progress', '{{done}} of {{total}} steps done', { done: progress.done, total: progress.total })}
      className="absolute inset-x-0 bottom-0 h-1 bg-white/25">
      <span className="block h-full rounded-r-[2px] bg-white transition-[width] duration-500" style={{ width: `${percent}%` }} />
    </div> : null}
  </header>
}
