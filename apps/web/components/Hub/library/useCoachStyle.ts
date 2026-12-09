'use client'

import { useSyncExternalStore } from 'react'
import { styleForSurface, type CoachStyle } from './coachFaces'

/**
 * DEV-352: the face style that suits the learner's look right now. The look's dark side puts `.dark` on <html>
 * (next-themes, and pages pinned to light remove it), so this watches that class rather than the theme setting.
 */
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  return () => observer.disconnect()
}

const isDark = () => document.documentElement.classList.contains('dark')
// The app's default theme is dark (app/layout.tsx), so the server draws the faces for a dark surface.
const serverIsDark = () => true

export function useCoachStyle(): CoachStyle {
  return styleForSurface(useSyncExternalStore(subscribe, isDark, serverIsDark))
}
