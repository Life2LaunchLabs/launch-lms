import { getAPIUrl } from '@services/config/config'
import { RequestBodyWithAuthHeader, errorHandling } from '@services/utils/ts/requests'

/** A drafted step: what finishing it asks for (nothing, a written answer, a file, a photo or a tick). */
export type HubGoalDraftStep = { title: string; description: string; asks: 'nothing' | 'words' | 'file' | 'photo' | 'check' }

export type HubGoalDraftStage = {
  title: string
  steps: HubGoalDraftStep[]
  /** Against the draft it replaced (CH-64): a stage that's new, and how many of its steps are new. */
  new_stage?: boolean
  new_steps?: number
  changed?: boolean
}

/** A question Coach asked while making a goal (its choices), or the whole goal shown as a draft (CH-61 to CH-64). */
export type HubGoalDraft = {
  draft_uuid: string
  kind: 'question' | 'draft'
  status: 'asked' | 'open' | 'replaced' | 'undone' | 'added' | 'dropped'
  choices?: string[]
  title?: string
  why?: string
  stages?: HubGoalDraftStage[]
  changed?: boolean
  title_changed?: boolean
  change_note?: string
  can_undo?: boolean
  /** The learner's current phase, which an added goal goes in; null when they have no life plan yet. */
  phase?: string | null
  goal_uuid?: string | null
}

async function act(orgId: number, draftUuid: string, action: 'add' | 'not-now' | 'undo', accessToken: string): Promise<HubGoalDraft> {
  const response = await fetch(`${getAPIUrl()}hub/goal-drafts/${encodeURIComponent(draftUuid)}/${action}?org_id=${encodeURIComponent(orgId)}`,
    RequestBodyWithAuthHeader('POST', {}, null, accessToken))
  if (!response.ok) return errorHandling(response)
  return response.json()
}

/** Makes the draft the learner's own goal; returns the draft with its goal_uuid. */
export const addHubGoalDraft = (orgId: number, draftUuid: string, accessToken: string) => act(orgId, draftUuid, 'add', accessToken)
/** Not now: drops the draft. Nothing was made. */
export const dropHubGoalDraft = (orgId: number, draftUuid: string, accessToken: string) => act(orgId, draftUuid, 'not-now', accessToken)
/** Undo that change: returns the draft from before it, now the one on screen. */
export const undoHubGoalDraft = (orgId: number, draftUuid: string, accessToken: string) => act(orgId, draftUuid, 'undo', accessToken)
