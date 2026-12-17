import { getAPIUrl } from '@services/config/config'
import { RequestBodyWithAuthHeader, errorHandling } from '@services/utils/ts/requests'
import type { Dispatch } from 'react'
import { streamedAct, type CoachThreadView, type ThreadAction, type ThreadEvent } from '@services/coach/activityThread'
import type { CoachOnboardingResult, LifePhaseKey } from '@services/onboarding/coach'

/** Welcome (GS-1): the sign-up chat with Coach as one coach activity thread, outside any plan (apps/api/src/services/coach/welcome.py). */

/** Welcome's own cards in the thread: the current phase, then the first plan (card type "host"). */
export const PHASE_CARD = 'phase_card'
export const PLAN_CARD = 'plan_card'

/** What a first phase is about, as the Plans map keeps it. */
export interface PhaseActivity { kind: 'learning' | 'working' | 'looking' | 'caring' | 'gap' | 'other'; level?: string | null }

/** The phase card's answer: the phase as the learner kept or changed it. Nothing about it is assumed. */
export interface PhaseCardValue { title: string; starts: string; months: number; activity: PhaseActivity | null }

/** The plan card's answer: the goal choice whose plan they keep, or null for the one their answer led to. */
export interface PlanCardValue { goal: string | null }

export interface SuggestedPhase extends PhaseCardValue { phase_key: LifePhaseKey | null }

export interface SuggestedPlan extends CoachOnboardingResult {
  /** The goal choice the answer was, if it was one of the choices. */
  goal: string | null
  /** The phase's goal choices, to swap the plan for another. */
  other_goals: Array<{ key: string; label: string }>
}

export interface WelcomeView extends CoachThreadView {
  /** They already have a first phase, so they're past Welcome. */
  welcomed: boolean
  /** What the phase and plan cards suggest, once the thread reaches them. */
  cards: { phase: SuggestedPhase | null; plan: SuggestedPlan | null }
}

export type WelcomeAction = ThreadAction | { action: 'pass' | 'wrap' }

const url = (path = '') => `${getAPIUrl()}onboarding/welcome${path}`

export const welcomeApi = {
  get: async (token: string): Promise<WelcomeView> => errorHandling(await fetch(url(), RequestBodyWithAuthHeader('GET', null, null, token))),
  act: async (body: WelcomeAction, token: string, onEvent?: Dispatch<ThreadEvent>): Promise<WelcomeView> =>
    streamedAct(url(), body, token, onEvent, async () => errorHandling(await fetch(url(), RequestBodyWithAuthHeader('POST', body, null, token)))),
  /** Make the phase and plan kept on the cards. Runs once. */
  finish: async (token: string): Promise<CoachOnboardingResult> => errorHandling(await fetch(url('/finish'), RequestBodyWithAuthHeader('POST', {}, null, token))),
}
