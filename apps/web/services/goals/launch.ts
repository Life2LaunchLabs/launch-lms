import { RequestBodyWithAuthHeader, errorHandling } from '@services/utils/ts/requests'
import type { Dispatch } from 'react'
import { streamedAct, type CoachThreadView, type ThreadAction, type ThreadEvent } from '@services/coach/activityThread'
import { goalsUrl, goalUrl } from './goals'

/** The launch flow: a draft goal, the launch activity, and the learner's run of it. */
export interface GoalLaunch {
  goal: { goal_uuid: string; title: string; status: string }
  activity: any
  run: any | null
}

/** A template the learner can start their goal from. */
export interface LaunchTemplate {
  template_uuid: string
  title: string
  description: string
  thumbnail_image: string
  stage_count: number
  step_count: number
}

const call = async <T,>(url: string, token?: string, method = 'GET', body: any = null): Promise<T> =>
  errorHandling(await fetch(url, RequestBodyWithAuthHeader(method, body, null, token)))

export const launchTemplatesUrl = (goalUuid: string, q = '', limit = 3) =>
  goalUrl(goalUuid, `/launch/templates?limit=${limit}${q ? `&q=${encodeURIComponent(q)}` : ''}`)

export const goalLaunchApi = {
  /** A new draft goal, or the draft named, with its launch run. */
  start: (data: { org_id?: number | null; goal_uuid?: string }, token?: string) => call<GoalLaunch>(goalsUrl('/launch'), token, 'POST', data),
  get: (goalUuid: string, token?: string) => call<GoalLaunch>(goalUrl(goalUuid, '/launch'), token),
}

/** Setting up the draft as a coach activity (apps/api/src/services/coach/goal_setup.py). */
export const SETUP_PLAN_CARD = 'plan_card'
export interface GoalSetupView extends CoachThreadView {
  /** The plans that fit, once the thread reaches the plan card. */
  cards: { plans: LaunchTemplate[] | null }
}
export type GoalSetupAction = ThreadAction | { action: 'pass' | 'wrap' }

export const goalSetupApi = {
  get: (goalUuid: string, token?: string) => call<GoalSetupView>(goalUrl(goalUuid, '/setup'), token),
  act: (goalUuid: string, body: GoalSetupAction, token?: string, onEvent?: Dispatch<ThreadEvent>) =>
    streamedAct(goalUrl(goalUuid, '/setup'), body, token || '', onEvent, () => call<GoalSetupView>(goalUrl(goalUuid, '/setup'), token, 'POST', body)),
  /** The goal goes live with what was answered. */
  finish: (goalUuid: string, token?: string) => call<{ goal_uuid: string; title: string; status: string }>(goalUrl(goalUuid, '/setup/finish'), token, 'POST', {}),
}
