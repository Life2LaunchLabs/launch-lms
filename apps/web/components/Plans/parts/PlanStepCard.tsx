'use client'

import type { CSSProperties, ReactNode } from 'react'
import { CaretRight, ChatCircleText, Check, ClipboardText, Eye, LockSimple, Play, Sparkle, type Icon } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { PLAN_ACCENT, PLAN_EDGE, PLAN_FACE, PLAN_FACE_INK, PLAN_SOFT, edgeOf } from './planShades'

/**
 * D-1 Plan step card: one step of a plan path, an icon and a line of text. The state sets the node, the edge
 * and what the right side does. Up next is one per plan (sent back first, then due soonest, then the first open
 * step); check-only steps are completed from the card; has parts and activity open the step; done stays in place,
 * struck through, with a green check; locked can't be opened yet. Done and waiting cards still open, to see what was
 * handed in, when given onOpen, without the caret that says there's something to do.
 */
export type PlanStepState = 'up-next' | 'check-only' | 'has-parts' | 'done' | 'sent-back' | 'waiting' | 'activity' | 'locked'

type Look = { icon: Icon; node: CSSProperties; glyph: string; meta?: string; edge?: string; above?: () => string; opens: boolean }

const LOOKS: Record<PlanStepState, Look> = {
  'up-next': { icon: Sparkle, node: { background: PLAN_FACE, boxShadow: `0 3px 0 ${PLAN_EDGE}` }, glyph: PLAN_FACE_INK, edge: PLAN_FACE, above: () => tr('plans.step_card.up_next', 'Up next'), opens: true },
  'check-only': { icon: Check, node: { background: PLAN_SOFT }, glyph: PLAN_ACCENT, opens: false },
  'has-parts': { icon: ClipboardText, node: { background: PLAN_SOFT }, glyph: PLAN_ACCENT, opens: true },
  done: { icon: Check, node: { background: 'hsl(var(--good-soft))' }, glyph: 'hsl(var(--good))', meta: 'text-good', opens: false },
  'sent-back': { icon: ChatCircleText, node: { background: 'hsl(var(--late))', boxShadow: `0 3px 0 ${edgeOf('late')}` }, glyph: 'hsl(var(--card))', meta: 'text-late', edge: 'hsl(var(--late))', above: () => tr('plans.step_card.sent_back', 'Needs another look'), opens: true },
  waiting: { icon: Eye, node: { background: 'hsl(var(--muted))' }, glyph: 'hsl(var(--muted-foreground))', opens: false },
  activity: { icon: Play, node: { background: 'hsl(var(--ask-soft))' }, glyph: 'hsl(var(--ask))', opens: true },
  locked: { icon: LockSimple, node: { background: 'hsl(var(--muted))' }, glyph: 'hsl(var(--muted-foreground))', opens: false },
}

export function PlanStepCard({ state, title, titleContent, meta, icon, onOpen, onCheck, checking = false, className }: {
  state: PlanStepState
  title: string
  /** What shows as the title when it isn't plain text (a translated title, say); title still names the step to screen readers. */
  titleContent?: ReactNode
  /** The line under the title: the parts, who sent it back and why, who is reviewing, the activity's length. */
  meta?: ReactNode
  /** Overrides the state's icon (an Up next step keeps its own kind's icon, for one). */
  icon?: Icon
  /** Opens the step: its tray, or the activity full screen. */
  onOpen?: () => void
  /** Completes a check-only step from the card. */
  onCheck?: () => void
  checking?: boolean
  className?: string
}) {
  const look = LOOKS[state]
  const Glyph = icon || look.icon
  const raised = look.edge ? { borderColor: look.edge, boxShadow: `0 4px 0 ${state === 'up-next' ? PLAN_EDGE : edgeOf('late')}` } : undefined
  const body = <>
    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full" style={look.node} aria-hidden="true"><Glyph size={24} weight="bold" style={{ color: look.glyph }} /></span>
    <span className="grid min-w-0 flex-1 gap-[3px] text-left">
      <span className={cn('truncate text-[15px] font-semibold leading-[22px] tracking-[-0.02em]', state === 'done' ? 'text-muted-foreground line-through' : state === 'locked' ? 'text-muted-foreground' : 'text-foreground')}>{titleContent ?? title}</span>
      {meta ? <span className={cn('truncate text-xs font-medium leading-4 tracking-[-0.02em]', look.meta || 'text-muted-foreground')}>{meta}</span> : null}
    </span>
  </>
  const opens = !!onOpen && (look.opens || state === 'done' || state === 'waiting')
  return <div className={cn('grid', className)} data-step-state={state}>
    {look.above ? <span className="mb-1.5 ml-1.5 w-fit rounded-full px-2.5 py-1 text-xs font-extrabold uppercase leading-4 tracking-[0.04em] text-card" style={{ background: look.edge }}>{look.above()}</span> : null}
    <div className={cn('flex items-center gap-3 rounded-2xl bg-card p-3', look.edge ? 'border-2' : 'border border-border', !look.edge && look.opens && 'shadow-[0_3px_0_hsl(var(--border))]')} style={raised}>
      {opens
        ? <button type="button" onClick={onOpen} className="-m-1 flex min-w-0 flex-1 items-center gap-3 rounded-xl p-1 outline-none focus-visible:ring-2 focus-visible:ring-[var(--plan-face,hsl(var(--brand)))]">{body}{look.opens ? <CaretRight data-caret="" size={20} weight="bold" className="shrink-0" style={{ color: look.edge || 'hsl(var(--muted-foreground))' }} aria-hidden="true" /> : null}</button>
        : <div className="flex min-w-0 flex-1 items-center gap-3" aria-disabled={state === 'locked' || undefined}>{body}</div>}
      {state === 'check-only'
        ? <button type="button" onClick={onCheck} disabled={checking || !onCheck} aria-label={tr('plans.step_card.mark_done', 'Mark {{title}} done', { title })}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full border-2 border-edge bg-card text-edge transition-colors hover:border-good hover:bg-good-soft hover:text-good focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-good disabled:opacity-50">
          <Check size={18} weight="bold" aria-hidden="true" /></button>
        : state === 'done' ? <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-good text-card" style={{ boxShadow: `0 2px 0 ${edgeOf('good')}` }} role="img" aria-label={tr('plans.step_card.done', 'Done')}>
          <Check size={18} weight="bold" aria-hidden="true" /></span> : null}
    </div>
  </div>
}
