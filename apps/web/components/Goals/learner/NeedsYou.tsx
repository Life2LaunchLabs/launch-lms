'use client'

import React from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import type { Goal, Step } from '@services/goals/types'
import { UpChip } from '@components/Plans/parts'

import { tr } from '@/lib/tr'

const DAY = 24 * 60 * 60 * 1000

/** Days from today to a date ("2026-12-07"), counted in whole days; negative once it has passed. */
function daysUntil(value: string, today: Date) {
  const due = new Date(`${value.slice(0, 10)}T12:00:00`)
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12)
  return Math.round((due.getTime() - start.getTime()) / DAY)
}

/** Steps that need the learner (PN-50), in path order: sent back, or still to do and due within 3 days. */
export function stepsThatNeedYou(goal: Pick<Goal, 'stages' | 'unstaged_steps'>, today = new Date()): Step[] {
  const steps = [...goal.stages.flatMap((stage) => stage.steps), ...goal.unstaged_steps]
  return steps.filter((step) => step.state === 'retry'
    || ((step.state === 'open' || step.state === 'started') && Boolean(step.due_date) && daysUntil(String(step.due_date), today) <= 3))
}

export function needsYouLabel(count: number) {
  return count === 1 ? tr('goals.needs_you.one', '1 step needs you') : tr('goals.needs_you.many', '{{count}} steps need you', { count })
}

/**
 * When steps that need the learner are out of view, a pill says how many and brings the first one
 * into view in one tap (PN-50). It watches the steps' rows and hides while every one is on screen.
 */
// eslint-disable-next-line no-unused-vars
export function NeedsYouPill({ goal, onGo, chip = false }: { goal: Goal; onGo: (stepUuid: string) => void; chip?: boolean }) {
  const steps = React.useMemo(() => stepsThatNeedYou(goal), [goal])
  const key = steps.map((step) => step.step_uuid).join(',')
  const [hidden, setHidden] = React.useState<Record<string, 'above' | 'below'>>({})
  React.useEffect(() => {
    if (!key || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver((records) => setHidden((now) => {
      const next = { ...now }
      for (const record of records) {
        const uuid = (record.target as HTMLElement).dataset.stepShell || ''
        if (record.isIntersecting) delete next[uuid]
        else next[uuid] = record.boundingClientRect.top < (record.rootBounds?.top ?? 0) + 1 ? 'above' : 'below'
      }
      return next
    }), { rootMargin: '-140px 0px -96px 0px' })
    for (const uuid of key.split(',')) {
      const row = document.querySelector(`[data-step-shell="${uuid}"]`)
      if (row) observer.observe(row)
    }
    return () => observer.disconnect()
  }, [key])
  const out = steps.filter((step) => hidden[step.step_uuid])
  if (!out.length) return null
  const first = out[0]
  const Arrow = hidden[first.step_uuid] === 'above' ? ArrowUp : ArrowDown
  // On the card path it's the D-4 up chip, under the pinned plan header and the stage divider stuck below it.
  if (chip) return <div className="pointer-events-none sticky top-[calc(var(--test-persona-bar-h,0px)+var(--join-banner-h,0px)+var(--plan-header-h,0px)+4.25rem)] z-20 -mb-2.5 flex h-0 justify-center">
    <UpChip data-needs-you="" count={out.length} down={hidden[first.step_uuid] !== 'above'} onClick={() => onGo(first.step_uuid)} className="pointer-events-auto" />
  </div>
  return <div className="pointer-events-none sticky top-[calc(var(--test-persona-bar-h,0px)+var(--join-banner-h,0px)+9.25rem)] z-20 -mb-4 flex h-0 justify-center">
    <button type="button" data-needs-you onClick={() => onGo(first.step_uuid)}
      className="pointer-events-auto flex h-9 items-center gap-1.5 rounded-full border-2 border-border bg-card px-3.5 text-sm font-bold text-red-600 shadow-[0_3px_0_hsl(var(--edge))] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 dark:text-red-400">
      <Arrow size={15} aria-hidden="true" />{needsYouLabel(out.length)}
    </button>
  </div>
}
