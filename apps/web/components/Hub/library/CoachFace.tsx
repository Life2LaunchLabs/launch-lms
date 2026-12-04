'use client'

import { coachFaceSrc, type CoachAvatarSet, type CoachEmote } from './coachFaces'
import { useCoachAvatarSet } from './CoachAvatarContext'

/**
 * Coach's face (D-9): artwork with fixed colors, never themed. Sizes in use: tip 22, edge peek 30, tip card 32,
 * phone button 44, activity beat 64, activity done 120.
 */
export function CoachFace({ emote = 'idle', size = 96, set, className = '', label }: {
  emote?: CoachEmote
  size?: number
  /** Overrides the set from context, e.g. to preview an uploaded set. */
  set?: CoachAvatarSet | null
  className?: string
  /** Leave out when the face is decoration next to Coach's name. */
  label?: string
}) {
  const contextSet = useCoachAvatarSet()
  const src = coachFaceSrc(emote, set === undefined ? contextSet : set)
  return <img src={src} width={size} height={size} alt={label || ''} aria-hidden={label ? undefined : true} data-coach-emote={emote} draggable={false}
    className={`shrink-0 select-none object-contain ${className}`} style={{ width: size, height: size }} />
}
