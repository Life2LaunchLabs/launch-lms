import { getAPIUrl } from '@services/config/config'
import { RequestBodyWithAuthHeader, errorHandling } from '@services/utils/ts/requests'
import { coachApiBase } from './apiBase'
import type { HubLaunchCard, HubLaunchCardsSettings, LaunchCardAudience } from '@services/hub/launchCards'

// Platform › Coach: the one coaching policy every learner's Coach runs on.

export type CoachProvider = 'openai' | 'anthropic'
export type CoachTier = 'fast' | 'standard' | 'deep'
export const COACH_TIERS: CoachTier[] = ['fast', 'standard', 'deep']
export const PROVIDER_NAMES: Record<CoachProvider, string> = { openai: 'OpenAI', anthropic: 'Anthropic' }

export type CoachModelSettings = {
  max_output_tokens: number
  reasoning_effort: 'default' | 'none' | 'low' | 'medium' | 'high' | 'xhigh'
  verbosity: 'default' | 'low' | 'medium' | 'high'
  thinking_effort: 'default' | 'low' | 'medium' | 'high' | 'xhigh' | 'max'
}

export type CoachTierConfig = { key_uuid: string; provider: CoachProvider | null; model: string; settings: CoachModelSettings }
export type CoachKey = { key_uuid: string; provider: CoachProvider; label: string; last_four: string; created_at: string; updated_at: string }
// DEV-381: each tool carries its own instructions, sent to Coach while the tool is on.
export type CoachAbility = { key: string; group: string; label: string; detail: string; enabled: boolean; instructions: string }
export type CoachTrigger = { key: string; label: string; detail: string; tier: CoachTier }
export type CoachPlaybook = { playbook_uuid: string; title: string; used_when: string; body: string; always: boolean; enabled: boolean; moment: string | null; updated_at: string; changed?: boolean }
// CO-11: how close a playbook's "Use when" must be to the conversation, and the most playbook text Coach reads.
export type CoachMatching = { min_similarity: number; max_chars: number }
// One per trigger: what Coach gets when it happens, and the tier it runs on.
export type CoachRoutine = { instructions: string; tier: CoachTier }

// CO-9: Coach is a set of agents. Exactly one is live; learners only ever talk to it.
export type CoachAgentStatus = 'live' | 'testing' | 'draft'
export type CoachAgentSection = 'model' | 'playbooks' | 'face' | 'tools'
export type CoachAgentCard = {
  agent_uuid: string; name: string; status: CoachAgentStatus; live: boolean; copied_from: string
  model: string; face: string | null; face_name: string
  playbook_count: number; always_count: number; off_count: number; tool_count: number; tool_total: number
  version: number | null; changed: CoachAgentSection[]; updated_at: string
}
export type CoachAgentView = CoachAgentCard & {
  tiers_set: CoachTier[]
  versions: CoachReleases
  tests: { count: number; last_run: CoachTestRun | null }
}

export type CoachPolicy = {
  agent: CoachAgentCard
  enabled: boolean
  ability_groups: { key: string; label: string }[]
  abilities: CoachAbility[]
  tiers: Record<CoachTier, CoachTierConfig>
  tier_uses: Record<CoachTier, string[]>
  keys: CoachKey[]
  triggers: CoachTrigger[]
  routines: Record<string, CoachRoutine>
  playbooks: CoachPlaybook[]
  matching: CoachMatching
  // DEV-381: when Coach picks each face it chooses itself (idle, talk, curious, cheer).
  face_rules: Record<string, string>
  built_in_rules: { title: string; text: string }[]
  release: CoachDraftSummary
  updated_at: string | null
}

// Edits on every tab change the draft; learners get the live release.
export type CoachDraftSummary = { live_number: number | null; current_number?: number | null; draft_changes: string[] }
export type CoachRelease = { release_uuid: string; number: number; note: string; changes: string[]; released_at: string; released_by: string; live: boolean; current?: boolean; tests: CoachTestRun | null }
export type CoachReleases = CoachDraftSummary & { releases: CoachRelease[]; draft_tests: CoachTestRun | null }

export type CoachTestMoment = 'learner_message' | 'goal_created' | 'conversation'
export type CoachRubricLine = { id: string; kind: 'must' | 'should'; text: string }
export type CoachTestLearner = {
  // A handle from the demo cast (C-11): each run reads that person's profile and goals as they stand.
  cast?: string
  headline: string
  bio: string
  location: string
  strengths: string[]
  values: string[]
  now: string[]
  goals: { title: string; why: string; next_steps: string[] }[]
}
export type CoachTestGoal = { title: string; why: string; target_date: string; steps: string[] }
export type CoachTestWrite = { title: string; moment: CoachTestMoment; learner: CoachTestLearner; message: string; persona: string; turns: number; goal: CoachTestGoal; rubric: CoachRubricLine[]; enabled: boolean }
export type CoachTest = CoachTestWrite & { test_uuid: string; updated_at: string }
export type CoachTestSample = { response: string; checks: { id: string; pass: boolean; evidence: string }[]; error?: string }
export type CoachTestSide = { samples: CoachTestSample[]; lines: Record<string, [number, number]> }
export type CoachTestScore = { must: [number, number]; should: [number, number]; failed_musts: { test: string; line: string; passed: number; total: number }[] }
export type CoachTestRun = {
  run_uuid: string
  status: 'running' | 'done' | 'failed'
  live_number: number | null
  calls: number
  done_calls: number
  summary: { draft?: CoachTestScore; live?: CoachTestScore }
  error: string
  started_at: string
  finished_at: string | null
  results?: { test_uuid: string; title: string; moment: CoachTestMoment; rubric: CoachRubricLine[]; sides: { draft?: CoachTestSide; live?: CoachTestSide } }[]
}
export type CoachReport = {
  report_uuid: string
  created_at: string
  reason: 'harmful' | 'wrong' | 'unhelpful' | 'other'
  reason_label: string
  note: string
  status: 'new' | 'reviewed'
  reviewed_at: string | null
  messages: { role: 'user' | 'assistant'; content: string }[]
  learner: CoachTestLearner
  draft_test: CoachTestWrite
}
export type CoachTests = {
  moments: { key: CoachTestMoment; label: string }[]
  runs_per_test: number
  estimate: number
  tests: CoachTest[]
  latest_run: CoachTestRun | null
  latest_run_is_on_draft: boolean
}

export type CoachPolicyUpdate = {
  enabled?: boolean
  abilities?: Record<string, boolean>
  tiers?: Partial<Record<CoachTier, { key_uuid: string; model: string; settings: CoachModelSettings }>>
  routines?: Record<string, CoachRoutine>
  matching?: CoachMatching
  tool_instructions?: Record<string, string>
  face_rules?: Record<string, string>
}

export type CoachModelOption = { id: string; name: string; description: string; available: boolean | null }
export type CoachModelCatalog = { provider: CoachProvider; source: 'curated' | 'live'; models: CoachModelOption[] }

export type CoachPlaybookWrite = Pick<CoachPlaybook, 'title' | 'used_when' | 'body' | 'always' | 'enabled'>

export const COACH_POLICY_PATH = 'superadmin/coach'

async function call<T>(path: string, token: string | undefined, method = 'GET', body: unknown = null): Promise<T> {
  // In the Coach sandbox (CO-10) the same calls go through the sandbox, as the admin who opened it.
  const response = await fetch(`${getAPIUrl()}${coachApiBase()}${path}`, RequestBodyWithAuthHeader(method, body, null, token))
  if (response.status === 204) return undefined as T
  return errorHandling(response) as Promise<T>
}

/** `?agent=<uuid>` for calls that act on one agent (CO-9); left out, the API uses the live agent. */
export function withAgent(path: string, agent?: string | null): string {
  if (!agent) return path
  return `${path}${path.includes('?') ? '&' : '?'}agent=${encodeURIComponent(agent)}`
}

/** The calls that act on one agent's unsaved changes, versions and tests. */
export function coachAgentApi(agent?: string | null) {
  const at = (path: string) => withAgent(path, agent)
  return {
    get: (token?: string) => call<CoachPolicy>(at(''), token),
    update: (payload: CoachPolicyUpdate, token?: string) => call<CoachPolicy>(at(''), token, 'PUT', payload),
    createPlaybook: (payload: CoachPlaybookWrite, token?: string) => call<CoachPlaybook>(at('/playbooks'), token, 'POST', payload),
    updatePlaybook: (uuid: string, payload: CoachPlaybookWrite, token?: string) => call<CoachPlaybook>(at(`/playbooks/${uuid}`), token, 'PUT', payload),
    deletePlaybook: (uuid: string, token?: string) => call<void>(at(`/playbooks/${uuid}`), token, 'DELETE'),
    orderPlaybooks: (uuids: string[], token?: string) => call<CoachPlaybook[]>(at('/playbooks/order'), token, 'PUT', { uuids }),
    releases: (token?: string) => call<CoachReleases>(at('/releases'), token),
    release: (note: string, token?: string) => call<CoachReleases>(at('/releases'), token, 'POST', { note }),
    rollBack: (releaseUuid: string, token?: string) => call<CoachReleases>(at(`/releases/${releaseUuid}/roll-back`), token, 'POST'),
    discardDraft: (token?: string) => call<CoachReleases>(at('/releases/discard-draft'), token, 'POST'),
    tests: (token?: string) => call<CoachTests>(at('/tests'), token),
    runTests: (token?: string) => call<CoachTestRun>(at('/tests/runs'), token, 'POST'),
  }
}
export type CoachAgentApi = ReturnType<typeof coachAgentApi>

export const coachAgentsApi = {
  list: (token?: string) => call<{ agents: CoachAgentCard[] }>('/agents', token),
  create: (payload: { name: string; copy_from?: string | null }, token?: string) => call<CoachAgentCard>('/agents', token, 'POST', payload),
  get: (agent: string, token?: string) => call<CoachAgentView>(`/agents/${encodeURIComponent(agent)}`, token),
  rename: (agent: string, name: string, token?: string) => call<CoachAgentCard>(`/agents/${encodeURIComponent(agent)}`, token, 'PATCH', { name }),
  makeLive: (agent: string, token?: string) => call<CoachAgentCard>(`/agents/${encodeURIComponent(agent)}/make-live`, token, 'POST'),
  remove: (agent: string, token?: string) => call<void>(`/agents/${encodeURIComponent(agent)}`, token, 'DELETE'),
}

// One person in the demo cast (C-11): the fake learners demos, the sandbox, user tests and Coach tests share.
export type CoachCastPerson = {
  handle: string
  user_id: number
  first_name: string
  last_name: string
  role_line: string
  description: string
  avatar_image: string
  in_public_demo: boolean
  new_learner: boolean
  goal_count: number
  knows: Record<string, unknown>
  knows_chars: number
}

export const coachAdminApi = {
  ...coachAgentApi(),

  createKey: (payload: { provider: CoachProvider; label: string; api_key: string }, token?: string) => call<CoachKey>('/keys', token, 'POST', payload),
  updateKey: (keyUuid: string, payload: { label?: string; api_key?: string }, token?: string) => call<CoachKey>(`/keys/${keyUuid}`, token, 'PATCH', payload),
  deleteKey: (keyUuid: string, token?: string) => call<void>(`/keys/${keyUuid}`, token, 'DELETE'),
  models: (keyUuid: string, token?: string) => call<CoachModelCatalog>(`/keys/${keyUuid}/models`, token),

  createTest: (payload: CoachTestWrite, token?: string) => call<CoachTest>('/tests', token, 'POST', payload),
  updateTest: (uuid: string, payload: CoachTestWrite, token?: string) => call<CoachTest>(`/tests/${uuid}`, token, 'PUT', payload),
  deleteTest: (uuid: string, token?: string) => call<void>(`/tests/${uuid}`, token, 'DELETE'),
  reports: (token?: string) => call<CoachReport[]>('/reports', token),
  cast: (token?: string) => call<{ cast: CoachCastPerson[] }>('/cast', token),
  reviewReport: (uuid: string, token?: string) => call<unknown>(`/reports/${uuid}/review`, token, 'POST'),

  launchCards: (audience: LaunchCardAudience, token?: string) => call<HubLaunchCardsSettings>(`/launch-cards?audience=${audience}`, token),
  // Passing null restores the platform defaults.
  saveLaunchCards: (audience: LaunchCardAudience, cards: HubLaunchCard[] | null, token?: string) => call<HubLaunchCardsSettings>(`/launch-cards?audience=${audience}`, token, 'PUT', { cards }),
}
