import { getAPIUrl } from '@services/config/config'
import { RequestBodyWithAuthHeader, errorHandling } from '@services/utils/ts/requests'
import type { CoachThreadView, ThreadAction } from '@services/coach/activityThread'
import type { CoachOnboardingResult } from '@services/onboarding/coach'

/** Welcome (GS-1): the sign-up chat with Coach as one coach activity thread, outside any plan (apps/api/src/services/coach/welcome.py). */

/** What a first phase is about, as the Plans map keeps it. */
export interface PhaseActivity { kind: 'learning' | 'working' | 'looking' | 'caring' | 'gap' | 'other'; level?: string | null }

/** The first phase as suggested; every field is shown to keep or change, nothing is assumed. */
export interface SuggestedPhase { title: string; starts: string; months: number; activity: PhaseActivity | null }

export interface WelcomeEnding extends CoachOnboardingResult {
  phase: SuggestedPhase
  /** The phase's other goal choices, for Show me other plans. */
  other_goals: Array<{ key: string; label: string }>
}

export interface WelcomeView extends CoachThreadView {
  /** They already have a first phase, so they're past Welcome. */
  welcomed: boolean
  /** Once the chat is finished: the first phase and plan it leads to. */
  ending: WelcomeEnding | null
}

export type WelcomeAction = ThreadAction | { action: 'pass' | 'reopen' | 'wrap' }

export interface WelcomeFinish { phase_title: string; starts: string; months: number; activity: PhaseActivity | null; goal?: string | null }

const url = (path = '') => `${getAPIUrl()}onboarding/welcome${path}`

export const welcomeApi = {
  get: async (token: string): Promise<WelcomeView> => errorHandling(await fetch(url(), RequestBodyWithAuthHeader('GET', null, null, token))),
  act: async (body: WelcomeAction, token: string): Promise<WelcomeView> => errorHandling(await fetch(url(), RequestBodyWithAuthHeader('POST', body, null, token))),
  finish: async (body: WelcomeFinish, token: string): Promise<CoachOnboardingResult> =>
    errorHandling(await fetch(url('/finish'), RequestBodyWithAuthHeader('POST', body, null, token))),
}
