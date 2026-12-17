import { demoRequest } from '@services/demo/demo'
import type { HubSurfaceHint } from '@services/hub/advisor'
import type { CoachAgentCard, CoachCastPerson } from './admin'

// The Coach sandbox (CO-10): a platform admin tries an agent as a demo learner in the real app.

export type SandboxView = {
  agent: CoachAgentCard
  agents: CoachAgentCard[]
  learner_user_id: number
  cast: CoachCastPerson[]
  operator: { first_name: string; last_name: string }
  main_org_slug: string
  expires_at: string
}
export type SandboxPlace = { kind: 'page' | 'activity'; title: string; detail: string; path: string }
export type SandboxScenario = {
  learner: { user_id: number | null; first_name: string; last_name: string; avatar_image: string; knows: string; knows_chars: number; knows_limit: number }
  context: { status: 'ready' | 'not_set_up'; page_path: string | null; page_title: string | null; facts: string; facts_chars: number }
  places: SandboxPlace[]
}
export type SandboxTool = { name: string; call?: Record<string, unknown>; result?: unknown }
export type SandboxPlaybookUse = { playbook_uuid?: string; title: string; score?: number | null; how?: 'always' | 'matched' }
export type SandboxReply = {
  number: number
  message_uuid: string
  conversation_uuid: string
  conversation_title: string
  at: string
  text: string
  agent: { agent_uuid: string; name: string; version: number | null } | null
  playbooks: SandboxPlaybookUse[]
  tools: SandboxTool[]
  face: { emote: string | null; why?: string }
  model: string | null
  input_tokens: number
  output_tokens: number
  ms: number | null
}
export type SandboxSession = {
  started_at: string
  minutes: number
  messages: number
  input_tokens: number
  output_tokens: number
  cost: number
  agents: { agent_uuid: string; name: string; version: number | null; replies: number }[]
  tools: { name: string; count: number }[]
  pages: { path: string; title: string; at: string }[]
}
export type SandboxChoice = 'save' | 'discard'

export const sandboxKeys = {
  view: 'coach-sandbox',
  log: 'coach-sandbox-log',
  session: 'coach-sandbox-session',
}

export const sandboxApi = {
  start: (agent: string, learner?: string) => demoRequest<{ pending: boolean }>('sandbox/start', 'POST', { agent, learner: learner || '' }),
  view: () => demoRequest<SandboxView>('sandbox'),
  switchAgent: (agent: string) => demoRequest<SandboxView>('sandbox/agent', 'POST', { agent }),
  scenario: (surface: HubSurfaceHint | null) => demoRequest<SandboxScenario>('sandbox/scenario', 'POST', { surface }),
  log: () => demoRequest<{ replies: SandboxReply[] }>('sandbox/log'),
  session: () => demoRequest<SandboxSession>('sandbox/session'),
  visit: (path: string, title: string) => demoRequest<{ ok: boolean }>('sandbox/pages', 'POST', { path, title }),
  reset: () => demoRequest<{ preparing: boolean }>('reset', 'POST'),
  unsaved: () => demoRequest<{ agents: CoachAgentCard[] }>('sandbox/done'),
  finish: (choices: Record<string, SandboxChoice>) => demoRequest<{ agent: string }>('admin/sandbox/done', 'POST', { choices }),
}

