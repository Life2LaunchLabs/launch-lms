'use client'

import { createContext, useContext, type ReactNode } from 'react'
import type { CoachAvatarSet } from './coachFaces'

/** The avatar set a platform admin turned on, or null for the default art pack (CH-50). */
const CoachAvatarContext = createContext<CoachAvatarSet | null>(null)

export function CoachAvatarProvider({ set, children }: { set: CoachAvatarSet | null; children: ReactNode }) {
  return <CoachAvatarContext.Provider value={set}>{children}</CoachAvatarContext.Provider>
}

export function useCoachAvatarSet(): CoachAvatarSet | null {
  return useContext(CoachAvatarContext)
}
