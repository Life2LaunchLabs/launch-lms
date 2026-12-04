'use client'

import React from 'react'
import { cn } from '@/lib/utils'

export type CoachEmote = 'idle' | 'talk' | 'thinking' | 'cheer' | 'oops' | 'hello' | 'curious' | 'proud'

/**
 * Coach's face in onboarding. Stands in until the shared Coach face (CO-2, DEV-302) lands, then wraps it.
 * ``halo`` puts the soft circle behind the big face on the first beat.
 */
export default function CoachSpot({ emote, size = 56, halo = false }: { emote: CoachEmote; size?: number; halo?: boolean }) {
  const happy = emote === 'hello' || emote === 'cheer' || emote === 'proud'
  const face = <svg viewBox="0 0 100 100" width={size} height={size} role="img" aria-label="Coach" className="shrink-0">
    <path d="M50 22 C 46 12, 40 8, 34 10 M50 22 C 54 12, 62 8, 68 11" stroke="#1f8a4c" strokeWidth="4" fill="none" strokeLinecap="round" />
    <ellipse cx="50" cy="60" rx="38" ry="34" fill="#2152e8" />
    <ellipse cx="34" cy="40" rx="8" ry="5" fill="#fff" opacity="0.8" />
    {happy
      ? <><path d="M30 56 q6 -7 12 0 M58 56 q6 -7 12 0" stroke="#111" strokeWidth="3.5" fill="none" strokeLinecap="round" /><path d="M40 68 q10 12 20 0 z" fill="#111" /></>
      : <><circle cx="37" cy="57" r="5" fill="#111" /><circle cx="63" cy="57" r="5" fill="#111" /><path d={emote === 'thinking' ? 'M44 72 h12' : 'M43 70 q7 6 14 0'} stroke="#111" strokeWidth="3.5" fill="none" strokeLinecap="round" /></>}
    <circle cx="26" cy="66" r="4.5" fill="#f08aa6" opacity="0.8" /><circle cx="74" cy="66" r="4.5" fill="#f08aa6" opacity="0.8" />
  </svg>
  if (!halo) return face
  return <span className={cn('grid place-items-center rounded-full bg-[var(--org-primary-color)]/10')} style={{ width: size * 1.2, height: size * 1.2 }}>{face}</span>
}
