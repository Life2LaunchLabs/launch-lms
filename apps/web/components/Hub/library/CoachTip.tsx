'use client'

import { X } from '@phosphor-icons/react'
import type { CSSProperties } from 'react'
import { tr } from '@/lib/tr'
import { CoachFace } from './CoachFace'
import type { CoachEmote } from './coachFaces'

/** Which side of the tip points at its target (D-11). Down end points from the far end of the bottom edge. */
export type CoachTipPointer = 'up' | 'down' | 'down-end' | 'left' | 'right' | 'none'

const pointerPlace: Record<Exclude<CoachTipPointer, 'none'>, CSSProperties> = {
  up: { top: -9, left: 26, width: 20, height: 10 },
  down: { bottom: -9, left: 26, width: 20, height: 10, transform: 'rotate(180deg)' },
  'down-end': { bottom: -9, right: 26, width: 20, height: 10, transform: 'rotate(180deg)' },
  right: { top: 18, right: -14, width: 20, height: 10, transform: 'rotate(90deg)', transformOrigin: 'center' },
  left: { top: 18, left: -14, width: 20, height: 10, transform: 'rotate(-90deg)', transformOrigin: 'center' },
}

/**
 * A short tip from Coach that points at the thing it is about (D-11, CH-23 to CH-25). It never blocks the page:
 * the learner can keep working, close it, or take it to Coach with Tell me more.
 */
export function CoachTip({ text, pointer = 'up', emote = 'idle', onMore, onDismiss, className = '', style, id }: {
  text: string
  pointer?: CoachTipPointer
  emote?: CoachEmote
  onMore?: () => void
  onDismiss?: () => void
  className?: string
  style?: CSSProperties
  id?: string
}) {
  return <div role="status" id={id} data-coach-tip data-pointer={pointer} style={style}
    className={`relative flex w-[300px] max-w-[calc(100vw-24px)] items-start gap-2.5 rounded-2xl border border-border bg-card p-2.5 text-foreground shadow-[0_6px_16px_rgba(0,0,0,0.18)] ${className}`}>
    <CoachFace emote={emote} size={32} />
    <div className="min-w-0 flex-1 text-[13px] font-semibold leading-[18px] tracking-[-0.02em]">
      <p className="[word-break:break-word]">{text}</p>
      {onMore ? <button type="button" onClick={onMore} className="mt-1.5 rounded text-brand underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">{tr('coach.tip.tell_me_more', 'Tell me more')}</button> : null}
    </div>
    {onDismiss ? <button type="button" onClick={onDismiss} aria-label={tr('coach.tip.dismiss', 'Dismiss tip')} className="-m-1 shrink-0 rounded p-1 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand">
      <X size={16} weight="bold" aria-hidden="true" />
    </button> : null}
    {pointer !== 'none' ? <svg aria-hidden="true" viewBox="0 0 20 10" className="absolute fill-card stroke-border [stroke-dasharray:28.3_100]" style={pointerPlace[pointer]}><path d="M0 10L10 0L20 10H0Z" /></svg> : null}
  </div>
}
