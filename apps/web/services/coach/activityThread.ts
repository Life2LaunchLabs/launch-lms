import { getAPIUrl } from '@services/config/config'
import { RequestBodyWithAuthHeader, errorHandling } from '@services/utils/ts/requests'
import type { AnswerValue, CoachScript, MomentFace, ResultCardSpec } from '@services/coach/activityScript'

/**
 * A learner's coach activity as one thread (CO-8). The server keeps the thread: each item is something Coach said,
 * something the learner said, or a picture or card that came down into it. A card that comes down again is a new item.
 */
export type ThreadEntry =
  | { id: string; kind: 'coach'; text: string; face?: MomentFace }
  | { id: string; kind: 'learner'; text: string }
  | { id: string; kind: 'media'; beat_id: string }
  | { id: string; kind: 'card'; beat_id: string; mark?: 'filled' | 'updated' }

export type ThreadState = {
  at: number
  finished: boolean
  thread: ThreadEntry[]
  answers: Record<string, AnswerValue>
  progress: number
}

/** The result kept on the plan once the activity is finished (CH-89). */
export type KeptResult = { made_on: string; answers: Record<string, AnswerValue>; result: ResultCardSpec }

export type CoachThreadView = {
  goal: { goal_uuid: string; title: string }
  step: { step_uuid: string; title: string }
  activity: { activity_uuid: string; title: string }
  /** The script as learners get it: no brief, no backgrounds. */
  script: CoachScript
  state: ThreadState | null
  result: KeptResult | null
  /** Only the learner the plan is for plays it; staff who can see the plan see it read-only. */
  can_play: boolean
}

export type ThreadAction =
  | { action: 'start' | 'again' }
  | { action: 'next'; text?: string }
  | { action: 'answer'; beat_id: string; value?: AnswerValue; comment?: string }
  | { action: 'done' | 'show'; beat_id: string }
  | { action: 'say'; text: string }

const threadUrl = (goalUuid: string, stepUuid: string) => `${getAPIUrl()}coach/plans/${encodeURIComponent(goalUuid)}/steps/${encodeURIComponent(stepUuid)}/thread`

export async function getCoachThread(goalUuid: string, stepUuid: string, accessToken: string): Promise<CoachThreadView> {
  const response = await fetch(threadUrl(goalUuid, stepUuid), RequestBodyWithAuthHeader('GET', null, null, accessToken))
  if (!response.ok) return errorHandling(response)
  return response.json()
}

/** One thing the learner does in the thread; the answer is the whole thread as it now stands. */
export async function actInCoachThread(goalUuid: string, stepUuid: string, body: ThreadAction, accessToken: string): Promise<CoachThreadView> {
  const response = await fetch(threadUrl(goalUuid, stepUuid), RequestBodyWithAuthHeader('POST', body, null, accessToken))
  if (!response.ok) return errorHandling(response)
  return response.json()
}
