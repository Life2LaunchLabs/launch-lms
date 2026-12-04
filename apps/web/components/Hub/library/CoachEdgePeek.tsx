'use client'

import type { PointerEvent as ReactPointerEvent } from 'react'
import { CoachFace } from './CoachFace'

/**
 * Coach at the edge of the page on a computer (D-12, CH-20, CH-22): the face in a soft round frame with a drag grip
 * below. Clicking opens the tray; dragging the grip sets the tray's width. New adds a brand dot.
 */
export function CoachEdgePeek({ hasNew = false, label, onOpen, onGripPointerDown, className = '' }: {
  hasNew?: boolean
  label: string
  onOpen?: () => void
  onGripPointerDown?: (event: ReactPointerEvent<HTMLSpanElement>) => void // eslint-disable-line no-unused-vars
  className?: string
}) {
  return <div className={`flex flex-col items-center gap-1.5 ${className}`} data-coach-peek data-new={hasNew || undefined}>
    <button type="button" onClick={onOpen} aria-label={label}
      className="relative grid size-9 place-items-center rounded-full border border-border bg-background shadow-[0_1px_3px_rgba(0,0,0,0.06)] transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
      <CoachFace emote={hasNew ? 'talk' : 'idle'} size={30} />
      {hasNew ? <span aria-hidden="true" className="absolute -right-1 -top-1 size-[11px] rounded-full border-[1.5px] border-background bg-brand" /> : null}
    </button>
    <span aria-hidden="true" onPointerDown={onGripPointerDown} className={`h-4 w-1 rounded-[2px] bg-border ${onGripPointerDown ? 'cursor-col-resize' : ''}`} data-coach-grip />
  </div>
}
