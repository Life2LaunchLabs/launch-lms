import { getAPIUrl } from '@services/config/config'
import { RequestBodyWithAuthHeader, errorHandling } from '@services/utils/ts/requests'
import type { PersonSummary } from '@services/goals/types'
import type { HelperRequest, OrgRole } from '@services/school/people'
import type { JoinRequest } from '@services/goals/planJoining'
import type { OrgJoinRequest } from '@services/organizations/joinRequests'
import type { StatusCounts } from '@services/assignments/assignments'

const q = encodeURIComponent
const base = (orgId: number, path: string) => `${getAPIUrl()}school/orgs/${orgId}/threads${path}`

async function request<T = any>(url: string, token?: string, method: 'GET' | 'POST' = 'GET'): Promise<T> {
  const response = await fetch(url, RequestBodyWithAuthHeader(method, null, null, token))
  return errorHandling(response)
}

/** What a thread can be narrowed to beside its plan and step: what waits on staff, or staff-only notes. */
export type ThreadFilter = 'all' | 'review' | 'questions' | 'requests' | 'past_due' | 'staff_only'
export type ThreadCounts = Record<Exclude<ThreadFilter, 'all'>, number>

export interface PlanCover { template_uuid: string; thumbnail_image: string | null; icon: string | null; color: string | null }

/** A plan a learner's thread covers, or an assignment a group's does, with how much waits on staff in it. */
export interface ThreadPlan {
  goal_uuid?: string
  assignment_uuid: string | null
  title: string
  status: 'active' | 'paused' | 'ended' | string
  cover: PlanCover | null
  needs: number
  group_id?: number | null
  /** A group's assignment: its chat with the whole group. */
  chat_uuid?: string | null
}

export type StepState = 'open' | 'started' | 'review' | 'changes' | 'done' | 'approved' | 'excused'
export interface ThreadStep {
  step_uuid: string
  step_key: string | null
  title: string
  type: string
  due_date: string | null
  state: StepState
  by_person: PersonSummary | null
  /** How many thread entries are about it. */
  updates: number
}

export interface ReviewItem { goal_uuid: string; assignment_uuid: string | null; step_uuid: string; step_key: string | null; title: string; submitted_at: string }
export interface QuestionItem { message_uuid: string; goal_uuid: string | null; step_uuid: string | null }
export interface PastDueItem {
  step_key: string; step_uuid?: string; title: string; due_date: string | null; goal_uuid?: string; assignment_uuid: string; learners?: PersonSummary[]
  /** In a learner's thread: when staff last nudged them about this step (UTC, no zone). */
  last_reminded_at?: string | null
}
export type ThreadRequest = HelperRequest & { goal_uuid: string }

/** A learner's thread as staff see it; with a staff member it's your direct chat, with no plans. */
export interface PersonThread {
  kind: 'learner' | 'staff'
  person: PersonSummary
  role: OrgRole
  chat_uuid: string | null
  /** Who else is on it, you first. */
  with: PersonSummary[]
  plans: ThreadPlan[]
  focus: string | null
  steps: ThreadStep[]
  counts: ThreadCounts
  review: ReviewItem[]
  questions: QuestionItem[]
  requests: ThreadRequest[]
  /** Plans they asked for in Discover, waiting on an answer (for staff who decide). */
  plan_requests: JoinRequest[]
  past_due: PastDueItem[]
}

export interface AskedItem { step_key: string | null; title: string; learners: PersonSummary[] }
export interface GroupThread {
  kind: 'group'
  group: { id: number; name: string; learner_count: number }
  chat_uuid: string | null
  /** Why there's no group chat here, when there isn't. */
  chat_note: string | null
  with: PersonSummary[]
  plans: ThreadPlan[]
  focus: string | null
  counts: ThreadCounts
  past_due: PastDueItem[]
  /** On a focused assignment: per step, who asked about it in their own thread and is still waiting. */
  asked: AskedItem[]
  /** On a focused assignment: hand-ins waiting on you, by template step key. */
  to_review?: Record<string, number>
  /** On a focused assignment: each step's updates by template step key, as dated lines with a count and names (CN-95). */
  step_activity?: Record<string, GroupStepLine[]>
}

/** One kind of update on a group step, by its learners or by one staff member, within a few hours. */
export interface GroupStepLine {
  event: 'finished' | 'turned_in' | 'approved' | 'changes' | 'marked_done' | 'excused'
  first_at: string
  last_at: string
  count: number
  /** The staff member who did it; none when learners did. */
  by: PersonSummary | null
  learners: PersonSummary[]
}

export interface StaffRoomThread { kind: 'staff_room'; title: string; chat_uuid: string; with: PersonSummary[]; counts: ThreadCounts }

export type OrgLogEntry =
  | { kind: 'org_created'; at: string; org: { name: string } }
  | { kind: 'staff_joined'; at: string; person: PersonSummary | null; role: 'admin' | 'staff' }
  | { kind: 'learners_joined'; at: string; count: number; people: PersonSummary[] }
  | { kind: 'invited'; at: string; role: 'staff' | 'learner'; count: number; by: PersonSummary | null; pending: number }
  /** Asking another organization to run its plan (incoming: they asked you), and the answer. */
  | { kind: 'plan_asked'; at: string; incoming: boolean; org: { name: string }; plan: string }
  | { kind: 'plan_answered'; at: string; incoming: boolean; org: { name: string }; plan: string; approved: boolean }
  | { kind: 'join_asked'; at: string; who: { name: string } }
  | { kind: 'join_answered'; at: string; who: { name: string }; approved: boolean; by: PersonSummary | null }
export interface OrgThread {
  kind: 'org'
  org: { id: number; name: string; slug: string; logo_image: string | null }
  can_post: false
  entries: OrgLogEntry[]
  /** People asking to join, for staff who answer. */
  join_requests: OrgJoinRequest[]
}

const focusQuery = (name: string, value?: string | null) => value ? `?${name}=${q(value)}` : ''

/** Where a row on the staff home opens (ThreadTarget on the Threads page). */
export type HomeThread = { kind: 'group'; group_id: number; plan?: string } | { kind: 'person'; user_id: number; plan?: string; assignment?: string } | { kind: 'staff_room' } | { kind: 'none' }
export interface HomeAssignment {
  assignment_uuid: string
  plan: { template_uuid: string; title: string; thumbnail_image?: string | null; icon?: any; color?: string | null }
  target: { type: 'group' | 'person' | 'email'; name: string; id?: number }
  learner_count: number
  counts: StatusCounts
  needs: { review: number; late: number; questions: number }
  done: number
  total: number
  thread: HomeThread
}
export interface HomeStaffRow { key: string; kind: 'staff_room' | 'staff_group'; title: string; preview: string; at: string | null; unread?: number; group_id?: number; people?: number }
export interface HomeRecent { key: string; target: HomeThread; title: string; sub: string; preview: string; at: string | null; acted_at: string; unread: number }
/** A staff member's Connect home (CN-80): staff threads, their assignments, their recent threads, and the organization. */
export interface StaffHome {
  staff: { threads: HomeStaffRow[]; new: number; latest: string; people: PersonSummary[] }
  assignments: HomeAssignment[]
  recent: HomeRecent[]
  org: { key: 'org'; kind: 'org'; title: string; preview: string; at: string | null; unread?: number }
}

export const threadKeys = {
  home: (orgId: number) => base(orgId, '/home'),
  person: (orgId: number, userId: number, goalUuid?: string | null) => base(orgId, `/people/${userId}${focusQuery('goal_uuid', goalUuid)}`),
  group: (orgId: number, groupId: number, assignmentUuid?: string | null) => base(orgId, `/groups/${groupId}${focusQuery('assignment_uuid', assignmentUuid)}`),
  staffRoom: (orgId: number) => base(orgId, '/staff'),
  org: (orgId: number) => base(orgId, '/org'),
}

export const threadsApi = {
  home: (orgId: number, token?: string) => request<StaffHome>(threadKeys.home(orgId), token),
  person: (orgId: number, userId: number, token?: string, goalUuid?: string | null) => request<PersonThread>(threadKeys.person(orgId, userId, goalUuid), token),
  group: (orgId: number, groupId: number, token?: string, assignmentUuid?: string | null) => request<GroupThread>(threadKeys.group(orgId, groupId, assignmentUuid), token),
  staffRoom: (orgId: number, token?: string) => request<StaffRoomThread>(threadKeys.staffRoom(orgId), token),
  org: (orgId: number, token?: string) => request<OrgThread>(threadKeys.org(orgId), token),
  /** Staff opened a learner's plan thread: it comes to the top of their Recent threads (CN-82). */
  opened: (orgId: number, userId: number, goalUuid: string, token?: string) =>
    request<{ acted_at: string }>(`${base(orgId, `/people/${userId}/opened`)}?goal_uuid=${encodeURIComponent(goalUuid)}`, token, 'POST'),
}
