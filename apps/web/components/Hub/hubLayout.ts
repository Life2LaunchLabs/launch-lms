import type { HubCoachState } from './HubContext'

/**
 * Below this width the page pane counts as a tablet (Tailwind's `lg`): with Coach open beside
 * it, the sidebar drops to the rail there. Wider panes keep the sidebar as the learner left it.
 */
export const PANE_TABLET_MAX = 1023

/** Whether the sidebar should be forced to the rail, given Coach's state and the page pane's measured width. */
export function navCompactBesideCoach(state: HubCoachState | undefined, paneWidth: number | null): boolean {
  if (state !== 'open') return false
  // Before the pane is measured, keep the sidebar as it is rather than flashing the rail.
  if (paneWidth === null) return false
  return paneWidth <= PANE_TABLET_MAX
}

/**
 * On a phone Coach covers the page, so going somewhere else from the tab bar puts it back to show where you went.
 * `redirect`: the page moved on by itself (it replaced the history entry, as /plans does on its way to the phase
 * page) right after a link asked for Coach. The learner didn't go anywhere, so Coach stays open (DEV-381: the
 * sandbox lands with Coach full screen on a phone).
 */
export function tuckOnNavigation({ phone, state, from, to, redirect = false }: { phone: boolean; state: HubCoachState; from: string | null; to: string | null; redirect?: boolean }): boolean {
  return phone && state === 'open' && from !== null && from !== to && !redirect
}
