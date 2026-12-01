import type { PersonSummary } from '@services/goals/types'
import { connectUrl, request, type ChatMessage, type PlanRoom } from './connect'

const q = encodeURIComponent

/** A room of a plan thread the viewer reads, with who's in it and whether they write there. */
export interface PlanThreadRoom { key: PlanRoom; name: string; people: PersonSummary[]; can_post: boolean }

/** A plan step as the step picker shows it: where it stands and, per room the viewer reads, how many messages and how many unread. */
export interface PlanThreadStep {
  step_uuid: string
  title: string
  status: string
  due_date: string | null
  behind: boolean
  count: number
  rooms: Partial<Record<PlanRoom, { count: number; unread: number }>>
  unread: number
}

/** A request to add a team member to the Main thread (CN-42): the learner asks, the helper accepts, staff approve. */
export interface MainRequest {
  request_uuid: string
  status: 'asked' | 'pending' | 'approved' | 'declined'
  helper: PersonSummary | null
  asked_by: PersonSummary | null
  creation_date: string
}

/** A plan thread's header (CN-30, CN-31, CN-41). Steps come active first. */
export interface PlanThread {
  goal_uuid: string
  title: string
  conversation_uuid: string | null
  org: { org_uuid: string; name: string; slug: string } | null
  learner: PersonSummary | null
  /** The viewer is the plan's learner. */
  mine: boolean
  /** A plan an organization gave the learner. */
  external: boolean
  rooms: PlanThreadRoom[]
  /** The room a message goes to when none is picked: My team on the learner's own plan, else the Main thread. */
  default_room: PlanRoom | null
  progress: { done: number; total: number; submitted: number; behind: number }
  status: string
  steps: PlanThreadStep[]
  /** A request to add the viewer to the Main thread, waiting on their answer. */
  main_request: MainRequest | null
  /** The learner sees options for their team here. */
  team_options: boolean
}

/** A step's messages in a room as one item (CN-35). */
export interface PlanStepItem {
  step_uuid: string
  title: string
  status: string
  count: number
  unread: number
  latest: ChatMessage
  at: string
  /** What the step's newest update did to it (CN-35), when that update is a progress card. */
  event?: { event: 'finished' | 'turned_in' | 'approved' | 'changes' | 'marked_done' | 'excused'; note?: string | null } | null
}

export interface PlanRoomFeed {
  goal_uuid: string
  conversation_uuid: string
  room: PlanRoom
  step_uuid: string | null
  /** In My team, `former` marks someone taken off the team (CN-55). */
  messages: Array<ChatMessage & { former?: boolean }>
  has_more: boolean
  step_items: PlanStepItem[]
  can_post: boolean
  /** The learner can share My team messages to the Main thread. */
  can_share: boolean
}

export type TeamLevel = 'off' | 'view' | 'comment'
export interface TeamAccessRow { user: PersonSummary; level: TeamLevel; in_main: boolean; main_request: MainRequest | null }
export interface TeamAccess { goal_uuid: string; people: TeamAccessRow[] }

const base = (goalUuid: string) => connectUrl(`/plans/${q(goalUuid)}`)

export const planThreadKeys = {
  thread: (goalUuid: string) => `${base(goalUuid)}/thread`,
  room: (goalUuid: string, room: PlanRoom, stepUuid?: string | null) => `${base(goalUuid)}/thread/rooms/${room}${stepUuid ? `?step_uuid=${q(stepUuid)}` : ''}`,
  team: (goalUuid: string) => `${base(goalUuid)}/team`,
}

export const planThreadApi = {
  thread: (goalUuid: string, token?: string) => request<PlanThread>(planThreadKeys.thread(goalUuid), token),
  room: (goalUuid: string, room: PlanRoom, stepUuid?: string | null, token?: string) => request<PlanRoomFeed>(planThreadKeys.room(goalUuid, room, stepUuid), token),
  /** Share a My team message to the Main thread. Without confirm, the error's detail lists who would read it. */
  share: (goalUuid: string, messageUuid: string, confirm: boolean, token?: string) =>
    request<ChatMessage>(`${base(goalUuid)}/thread/messages/${q(messageUuid)}/share`, token, 'POST', { confirm }),
  team: (goalUuid: string, token?: string) => request<TeamAccess>(planThreadKeys.team(goalUuid), token),
  setTeam: (goalUuid: string, userUuid: string, level: TeamLevel, token?: string) => request<TeamAccess>(`${base(goalUuid)}/team/${q(userUuid)}`, token, 'PUT', { level }),
  askForMain: (goalUuid: string, userUuid: string, token?: string) => request<MainRequest>(`${base(goalUuid)}/main-requests`, token, 'POST', { user_uuid: userUuid }),
  answerMain: (goalUuid: string, requestUuid: string, accept: boolean, token?: string) => request<MainRequest>(`${base(goalUuid)}/main-requests/${q(requestUuid)}/answer`, token, 'POST', { accept }),
  decideMain: (goalUuid: string, requestUuid: string, approve: boolean, token?: string) => request<MainRequest>(`${base(goalUuid)}/main-requests/${q(requestUuid)}/decide`, token, 'POST', { accept: approve }),
}
