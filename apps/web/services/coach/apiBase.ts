import { COACH_SANDBOX_API } from './sandboxPaths'

// Where Platform › Coach's calls go. Inside the Coach sandbox (CO-10) the demo session can't reach
// /superadmin, so the same calls go through the sandbox, which checks the admin who opened it.
let base = 'superadmin/coach'

export function coachApiBase(): string {
  return base
}

export function setSandboxCoachApi(on: boolean): void {
  base = on ? COACH_SANDBOX_API : 'superadmin/coach'
}
