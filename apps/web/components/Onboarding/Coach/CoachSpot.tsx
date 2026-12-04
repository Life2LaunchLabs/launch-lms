'use client'

import React from 'react'
import { CoachFace, type CoachEmote } from '@components/Hub/library'

/**
 * Coach's face in onboarding: the shared CoachFace (D-9). ``halo`` puts the soft circle behind the big face on the
 * first beat.
 */
export default function CoachSpot({ emote, size = 56, halo = false }: { emote: CoachEmote; size?: number; halo?: boolean }) {
  const face = <CoachFace emote={emote} size={size} label={halo ? 'Coach' : undefined} />
  if (!halo) return face
  return <span className="grid place-items-center rounded-full bg-[var(--org-primary-color)]/10" style={{ width: size * 1.2, height: size * 1.2 }}>{face}</span>
}
