'use client'

import { useSyncExternalStore } from 'react'
import type { HubSurfaceHint } from '@services/hub/advisor'

// Small shared state for the Coach sandbox (CO-10): whether replies show their details (R8) and the
// page Coach is looking at (R5). The learner app publishes the surface; the sidebar reads it.

type State = { details: boolean; surface: HubSurfaceHint | null; active: boolean; focus: { section: string; item?: string; at: number } | null }
const DETAILS_KEY = 'launchlms-coach-sandbox-details'
let state: State = { details: true, surface: null, active: false, focus: null }
const listeners = new Set<() => void>()

function emit(next: Partial<State>) {
  state = { ...state, ...next }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

const SERVER: State = { details: false, surface: null, active: false, focus: null }

export function useSandboxState(): State {
  return useSyncExternalStore(subscribe, () => state, () => SERVER)
}

export function startSandboxState() {
  let details = true
  try { details = localStorage.getItem(DETAILS_KEY) !== 'off' } catch { /* storage unavailable */ }
  emit({ active: true, details })
}

export function stopSandboxState() {
  emit({ active: false })
}

export function setSandboxDetails(on: boolean) {
  try { localStorage.setItem(DETAILS_KEY, on ? 'on' : 'off') } catch { /* storage unavailable */ }
  emit({ details: on })
}

/** Called by the learner app's frame whenever the page Coach can read changes. */
export function publishSandboxSurface(surface: HubSurfaceHint | null) {
  if (JSON.stringify(state.surface) === JSON.stringify(surface)) return
  emit({ surface })
}

/** A tool chip in chat opens that section in the sidebar (R8), on the one tool when it is named. */
export function focusSandboxSection(section: string, item?: string) {
  emit({ focus: { section, item, at: Date.now() } })
}
