import { getAPIUrl } from '@services/config/config'
import type { Dispatch } from 'react'
import { streamedReply, type HubReplyEvent } from '@services/hub/advisorStream'
import { RequestBodyWithAuthHeader, errorHandling } from '@services/utils/ts/requests'
import type { AnswerValue, CoachScript, MomentFace, ResultCardSpec } from '@services/coach/activityScript'

/**
 * A learner's coach activity as one thread (CO-8). The server keeps the thread: each item is something Coach said,
 * something the learner said, or a picture or card that came down into it. A card that comes down again is a new item.
 */
/** Coach's face on a line: a moment's faces, or oops when it couldn't answer. */
export type ThreadFace = MomentFace | 'oops'

export type ThreadEntry =
  /** more: a side question's answer, with Tell me more and Back to the activity (CH-14). failed: what the learner
   *  said when Coach couldn't answer, for Try again (CH-17). */
  | { id: string; kind: 'coach'; text: string; face?: ThreadFace; more?: boolean; failed?: string; skipped?: boolean }
  | { id: string; kind: 'learner'; text: string }
  | { id: string; kind: 'media'; beat_id: string }
  | { id: string; kind: 'card'; beat_id: string; mark?: 'filled' | 'updated' }
  /** Something Coach showed to look at after an answer (CH-13): one of the organization's resources. */
  | { id: string; kind: 'look'; after: string; resource: LookResource }

export type LookResource = { resource_uuid: string; title: string; resource_type?: string | null; provider_name?: string | null; cover_image_url?: string | null; thumbnail_image?: string | null }

export type ThreadState = {
  at: number
  finished: boolean
  thread: ThreadEntry[]
  answers: Record<string, AnswerValue>
  progress: number
}

/** The result kept on the plan once the activity is finished (CH-89). */
export type KeptResult = { made_on: string; answers: Record<string, AnswerValue>; result: ResultCardSpec; went?: Went[] }

/** Where what the activity made went when it finished (CH-16). */
export type Went = { where: 'what_im_like' | 'project' | 'experience'; title: string; items: string[] }

/** The learner's answers as staff see them (CH-19): each question in order, side questions where they came up. */
export type AnswerRow =
  | { kind: 'answer'; number: number; answer_type: string; type: string; question: string; sentence: string | null; items: string[]; note: string | null; picks: number | null }
  | { kind: 'side'; asked: string; reply: string }
export type StaffAnswers = { rows: AnswerRow[]; went: Went[]; made_on: string | null }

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
  /** Staff only: the learner's answers, side questions and what it made (CH-19). */
  answers?: StaffAnswers | null
  /** The first name of the learner the plan is for. */
  learner_name?: string
}

export type ThreadAction =
  | { action: 'start' | 'again' }
  | { action: 'next'; text?: string }
  | { action: 'answer'; beat_id: string; value?: AnswerValue; comment?: string }
  | { action: 'done' | 'show'; beat_id: string }
  | { action: 'say'; text: string }
  | { action: 'retry' | 'skip' | 'back' }

const threadUrl = (goalUuid: string, stepUuid: string) => `${getAPIUrl()}coach/plans/${encodeURIComponent(goalUuid)}/steps/${encodeURIComponent(stepUuid)}/thread`

export async function getCoachThread(goalUuid: string, stepUuid: string, accessToken: string): Promise<CoachThreadView> {
  const response = await fetch(threadUrl(goalUuid, stepUuid), RequestBodyWithAuthHeader('GET', null, null, accessToken))
  if (!response.ok) return errorHandling(response)
  return response.json()
}

/** Coach's words as they're written (DEV-380): `line` starts a line, `text` and `delta` write it, `face` and `status` too. */
export type ThreadEvent = HubReplyEvent

/**
 * DEV-380: the actions where Coach may write a line of its own (answering the chat, reacting to a card) go to the
 * act route's `/stream` twin when the thread listens; the rest, and any stream that can't be reached, answer whole.
 */
export async function streamedAct<T>(url: string, body: { action: string }, accessToken: string, onEvent: Dispatch<ThreadEvent> | undefined, whole: () => Promise<T>): Promise<T> {
  if (!onEvent || !['say', 'retry', 'done'].includes(body.action)) return whole()
  return streamedReply<T>(`${url}/stream`, RequestBodyWithAuthHeader('POST', body, null, accessToken), onEvent, whole)
}

/** One thing the learner does in the thread; the answer is the whole thread as it now stands. */
export async function actInCoachThread(goalUuid: string, stepUuid: string, body: ThreadAction, accessToken: string, onEvent?: Dispatch<ThreadEvent>): Promise<CoachThreadView> {
  return streamedAct(threadUrl(goalUuid, stepUuid), body, accessToken, onEvent, async () => {
    const response = await fetch(threadUrl(goalUuid, stepUuid), RequestBodyWithAuthHeader('POST', body, null, accessToken))
    if (!response.ok) return errorHandling(response)
    return response.json()
  })
}
