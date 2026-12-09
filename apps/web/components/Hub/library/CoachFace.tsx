'use client'

import { coachFaceSrc, type CoachAvatarSet, type CoachEmote, type CoachStyle } from './coachFaces'
import { useCoachAvatarSet } from './CoachAvatarContext'
import { useCoachStyle } from './useCoachStyle'

/**
 * Coach's face (D-9): the acorn by default (DEV-352). Its style follows the learner's look: charcoal faces on the
 * light side, white faces on the dark side. Pass `tone` where the face sits on a background of its own (a colored
 * or dark panel). Sizes in use: tip 22, edge peek 30, tip card 32, phone button 44, activity beat 64, activity done 120.
 */
export function CoachFace({ emote = 'idle', size = 96, set, tone, className = '', label }: {
  emote?: CoachEmote
  size?: number
  /** Overrides the set from context, e.g. to preview an uploaded set. */
  set?: CoachAvatarSet | null
  /** The style to draw in, when the face's own background decides it rather than the look. */
  tone?: CoachStyle
  className?: string
  /** Leave out when the face is decoration next to Coach's name. */
  label?: string
}) {
  const contextSet = useCoachAvatarSet()
  const lookStyle = useCoachStyle()
  const style = tone || lookStyle
  const src = coachFaceSrc(emote, set === undefined ? contextSet : set, style)
  return <img src={src} width={size} height={size} alt={label || ''} aria-hidden={label ? undefined : true} data-coach-emote={emote} data-coach-style={style} draggable={false}
    className={`shrink-0 select-none object-contain ${className}`} style={{ width: size, height: size }} />
}
