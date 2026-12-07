import type { PersonSummary } from '@services/goals/types'
import { connectUrl, request } from './connect'

const q = encodeURIComponent

/** What a thread is about (CN-02). */
export type ThreadKind = 'plan' | 'group_plan' | 'group' | 'inbox' | 'team' | 'staff'

export interface OrgSummary { id: number; org_uuid: string; name: string; slug: string; logo_image?: string | null }

export interface ThreadContext {
  kind: ThreadKind
  title: string
  line: string
  goal_uuid?: string
  assignment_uuid?: string | null
  person?: PersonSummary | null
  org: OrgSummary | null
}

/** One thread in a list (CN-12): its context, the newest line the viewer may read, and whether it's unread. */
export interface ThreadRow {
  conversation_uuid: string
  context: ThreadContext
  /** `room_name` says which room the line is from when it isn't the Main thread (CN-16). */
  latest: { who: string | null; text: string; room: string; room_name?: string | null } | null
  time: string | null
  unread: number
  status: string
}

export interface HomeOrg extends OrgSummary { plans: number; unread: number; line: string; inbox_uuid: string | null }

/** Connect home (CN-10): the learner's team, their organizations, then recent threads. */
export interface ConnectHome {
  team: PersonSummary[]
  /** Learners whose team the viewer is on (CN-51). */
  teams: PersonSummary[]
  /** Teams the viewer was invited onto and hasn't answered. */
  invitations: Array<{ learner: PersonSummary; invited: string }>
  organizations: HomeOrg[]
  recent: ThreadRow[]
  more: number
}

/** A room All threads can be narrowed to (CN-20). Coach shows Coach's rooms. */
export type ThreadRoomFilter = 'main' | 'team' | 'staff' | 'coach'

export interface OrgPage { org: OrgSummary & { description: string; inbox_uuid: string | null }; /** Only on a learner's team here: helps on their plans, has none of their own. */ helping?: boolean; plans: Array<{ goal_uuid: string; title: string; status: string; icon?: string | null }>; threads: ThreadRow[] }
/** What a learner gave a member of their team (CN-56): their private portfolio and plans. Null off their team. */
export interface TeamGiven {
  portfolio: { username: string; can_comment: boolean } | null
  plans: Array<{ goal_uuid: string; title: string; level: 'view' | 'comment'; icon?: string | null }>
}
export interface PersonPage { person: PersonSummary; portfolio: { username: string } | null; threads: ThreadRow[]; given: TeamGiven | null }

export const connectHomeKeys = {
  home: () => connectUrl('/home'),
  threads: (room: Exclude<ThreadRoomFilter, 'coach'>) => connectUrl(`/threads?room=${room}`),
  org: (orgUuid: string) => connectUrl(`/organizations/${q(orgUuid)}`),
  person: (username: string) => connectUrl(`/people/${q(username)}/threads`),
}

export const connectHomeApi = {
  home: (token?: string) => request<ConnectHome>(connectHomeKeys.home(), token),
  threads: (room: Exclude<ThreadRoomFilter, 'coach'>, token?: string) => request<{ room: string; staff?: boolean; threads: ThreadRow[]; unread: number }>(connectHomeKeys.threads(room), token),
  org: (orgUuid: string, token?: string) => request<OrgPage>(connectHomeKeys.org(orgUuid), token),
  person: (username: string, token?: string) => request<PersonPage>(connectHomeKeys.person(username), token),
}
