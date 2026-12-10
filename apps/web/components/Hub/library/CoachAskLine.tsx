'use client'

import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { CoachFace } from './CoachFace'

/**
 * A "… with Coach" line on a page (Coach/Line): the small acorn face and muted semibold text, one tap to ask Coach.
 * Threshold sections, the goal page and "Ask Coach for more ideas" all use it, so Coach reads as one thing (DEV-356).
 */
export function CoachAskLine({ children, onAsk, face, className }: { children: ReactNode; onAsk?: () => void; face?: ReactNode; className?: string }) {
  return <button type="button" onClick={onAsk} data-coach-ask-line
    className={cn('flex w-full items-center gap-2 text-left text-[13px] font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring', className)}>
    <span className="flex size-5 shrink-0 items-center justify-center" aria-hidden="true">{face ?? <CoachFace emote="idle" size={20} />}</span>
    <span className="min-w-0 flex-1">{children}</span>
  </button>
}
