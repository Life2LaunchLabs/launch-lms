import { getAPIUrl } from '@services/config/config'
import { RequestBodyWithAuthHeader, errorHandling } from '@services/utils/ts/requests'

/** Onboarding with Coach (GS-1): apps/api/src/services/goals/coach_onboarding.py. */
export type LifePhaseKey = 'middle' | 'high' | 'college' | 'working' | 'other'

export interface CoachOnboardingChoices {
  phases: Array<{ key: LifePhaseKey; label: string; detail: string }>
  goals: Record<LifePhaseKey, Array<{ key: string; label: string }>>
  default_phase_title: string
}

/** The learner's answers; a skipped question is left out (CH-07). */
export interface CoachOnboardingAnswers {
  name?: string | null
  phase?: LifePhaseKey | null
  phase_text?: string | null
  goal?: string | null
  goal_text?: string | null
}

export interface StarterPlanPreview {
  letter: string
  template_uuid: string
  title: string
  goal_uuid: string | null
  stage: { title: string; steps: Array<{ title: string; type: string }> }
  more_stages: number
}

export interface CoachOnboardingResult {
  phase_key: LifePhaseKey | null
  phase_title: string
  plan: string
  goal_title: string
  plan_preview: StarterPlanPreview | null
  phase_id?: string
  goal_uuid?: string | null
}

export const coachOnboardingApi = {
  choices: async (): Promise<CoachOnboardingChoices> => errorHandling(await fetch(`${getAPIUrl()}onboarding/coach/choices`)),
  preview: async (answers: CoachOnboardingAnswers, token: string): Promise<CoachOnboardingResult> =>
    errorHandling(await fetch(`${getAPIUrl()}onboarding/coach/preview`, RequestBodyWithAuthHeader('POST', answers, null, token))),
  finish: async (answers: CoachOnboardingAnswers, token: string): Promise<CoachOnboardingResult> =>
    errorHandling(await fetch(`${getAPIUrl()}onboarding/coach/finish`, RequestBodyWithAuthHeader('POST', answers, null, token))),
}
