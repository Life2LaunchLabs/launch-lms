import { getAPIUrl } from '@services/config/config'
import { RequestBodyWithAuthHeader, errorHandling } from '@services/utils/ts/requests'
import type { PersonSummary } from '@services/goals/types'
import type { GroupReportCard } from '@services/goals/reports'
import type { SupportRequestCard } from '@services/school/support'

const q = encodeURIComponent
export type ConnectRequestState = { open: boolean; status: 'none' | 'asked' | 'connected' | 'known' | 'self' | 'unavailable'; chat_uuid: string | null }

export const connectUrl = (path = '') => `${getAPIUrl()}connect${path}`
export const filterQuery = (filter: ChatFilter) => {
  const params = new URLSearchParams()
  if (filter.goal_uuid) params.set('goal_uuid', filter.goal_uuid)
  if (filter.goal_uuid && filter.step_uuid) params.set('step_uuid', filter.step_uuid)
  if (filter.audience) params.set('audience', filter.audience)
  return params.size ? `?${params.toString()}` : ''
}

export async function request<T = any>(url: string, token?: string, method = 'GET', body: any = null): Promise<T> {
  const response = await fetch(url, RequestBodyWithAuthHeader(method, body, null, token))
  return errorHandling(response)
}

/** A card the app posted for someone, such as "3 comments on Earn a nursing degree". */
export interface GoalCommentsCard {
  type: 'goal_comments'
  goal_uuid: string
  goal_title: string
  count: number
  mentioned: boolean
  comment_uuid: string
  step_uuid: string | null
  excerpt: string
}

/** Portfolio news: someone was added to it, or comments landed on it. */
export interface PortfolioCard {
  type: 'portfolio_shared' | 'portfolio_comments'
  username: string
  role?: string
  item_title?: string
  count?: number
  comment_uuid?: string
  excerpt?: string
}

/** The app's record of work on a plan: it started, or steps were finished, turned in or reviewed. */
export interface ProgressCard {
  type: 'plan_progress'
  goal_uuid: string
  goal_title: string
  started: boolean
  /** note: what staff wrote with a review or a step they marked done. */
  events: { step_uuid: string; title: string; event: 'finished' | 'turned_in' | 'approved' | 'changes' | 'marked_done' | 'excused'; at: string; note?: string }[]
}

/** A learner tagged this organization in another chat. */
export interface OrgMentionCard {
  type: 'org_mention'
  from_chat: string
  excerpt: string
}

/** An invitation from an organization or a person, answered right in the chat. */
export interface InvitationCard {
  type: 'invitation'
  /** goal: a plan an organization assigned you. inbox: joining an organization, or helping on a plan. */
  source: 'goal' | 'inbox'
  inbox_uuid?: string
  action_kind?: string
  goal_uuid?: string | null
  subject: string
  text: string
  state: 'pending' | 'accepted' | 'declined' | 'expired' | string
  /** Whether it's yours to answer; others in the chat see who it's for. */
  for_me: boolean
  for_name?: string | null
}

/** A notice an organization sent, such as a welcome. */
export interface NoticeCard { type: 'notice'; subject: string; text: string }

/** A line about something that happened in the chat, such as who created the group. The sender did it. */
export interface EventCard { type: 'event'; event: 'group_created'; verb: string }

/** Staff reminded the learner about a step they haven't handed in. */
export interface StepReminderCard {
  type: 'step_reminder'
  goal_uuid: string
  goal_title: string
  step_uuid: string
  step_title: string
  due_date: string | null
  /** What staff wrote with it, if anything. */
  message: string | null
}

/** Plan tags say whether they're the chat's quiet scope, a plan from outside the chat, or one you can't see. */
type PlanRefFlags = { scope?: boolean; outside?: boolean; hidden?: boolean; /** Someone's portfolio, or an experience or project in it. */ portfolio?: boolean; item_kind?: PortfolioItemKind }

/** A plan, step, person, organization or resource a message tags inline, as the reader sees it now. */
export type MessageRef =
  | ({ kind: 'plan'; key: string; goal_uuid: string; title: string } & PlanRefFlags)
  | ({ kind: 'step'; key: string; goal_uuid: string; step_uuid: string; title: string; plan_title: string; status: string } & PlanRefFlags)
  | ({ kind: 'user'; key: string } & PersonSummary)
  | { kind: 'org'; key: string; id: number; org_uuid: string; name: string; slug: string; logo_image?: string | null }
  | { kind: 'resource'; key: string; resource_uuid: string; title: string; url: string; resource_type: string; provider_name?: string | null }

export interface ChatMessage {
  message_uuid: string
  kind: 'text' | 'card'
  /** Text with tags as tokens: <plan:goal>, <step:goal/step>, <user:uuid>, <org:uuid>, <resource:uuid>. */
  body: string
  /** The text with tags written out as names. */
  preview: string
  refs: MessageRef[]
  card: GoalCommentsCard | PortfolioCard | ProgressCard | OrgMentionCard | InvitationCard | NoticeCard | EventCard | StepReminderCard | GroupReportCard | SupportRequestCard | null
  sender: PersonSummary | null
  mine: boolean
  /** Only the organization's staff read it. */
  staff_only?: boolean
  /** In a plan thread, the room it's in. */
  room?: PlanRoom
  /** Cheers on it, each emoji once with how many and whether one is yours. */
  reactions?: Reaction[]
  creation_date: string
  update_date: string
}

export interface Reaction { emoji: string; count: number; mine: boolean }

export interface ChatSummary {
  conversation_uuid: string
  /** school: a learner and an organization's people on their plans, named after it. goal: a plan's own people. group: a group and its staff. cohort: an assignment's staff, or its whole group. */
  kind: 'direct' | 'group' | 'school' | 'goal' | 'cohort' | 'team'
  title: string
  people: PersonSummary[]
  /** Yours: active, or request while someone you don't know waits for your answer. */
  status: 'active' | 'request' | 'declined' | 'blocked'
  /** Both people have said yes, so links work. */
  accepted: boolean
  waiting_for_them: boolean
  unavailable: boolean
  unread: number
  last_message: ChatMessage | null
  last_message_at: string | null
  /** The organization an organization chat is with. */
  org?: { id: number; org_uuid: string; name: string; slug: string; logo_image?: string | null } | null
}

export interface TopicStep {
  step_uuid: string
  title: string
  status: string
  due_date: string | null
  behind: boolean
  /** Messages that tag this step. */
  count: number
  /** On a portfolio topic, what the step is. */
  item_kind?: PortfolioItemKind
}

export type PortfolioItemKind = 'experience' | 'project'

/** A plan a chat is about: where it stands, its steps, and how much talk there is about each. */
export interface ChatTopic {
  goal_uuid: string
  title: string
  status: string
  source: string
  count: number
  progress: { done: number; total: number; submitted: number; behind: number }
  steps: TopicStep[]
  /** For your plans from elsewhere: the organization it's with. */
  org_name?: string | null
  /** A portfolio talked about in a direct chat (source 'portfolio'): its experiences and projects are its steps. */
  portfolio?: { username: string; user_uuid: string; mine: boolean }
}

/** Who you can talk about a portfolio, or one item in it, with: the owner gets their people, anyone else the owner. */
export interface PortfolioChats {
  goal_uuid: string
  step_uuid: string | null
  mine: boolean
  people: Array<{ person: PersonSummary; conversation_uuid: string | null; count: number }>
}

export interface Chat extends ChatSummary {
  messages: ChatMessage[]
  has_more: boolean
  /** Whether you write here; people who can only view a plan read along. */
  can_post: boolean
  /** Why the organization's messaging policy keeps you from writing here, if it does. */
  policy_block?: string | null
  topics: ChatTopic[]
  /** Whether you can write messages only staff read here (staff, in a learner's or a group's chat). */
  can_post_staff_only?: boolean
  /** A group's assignment thread: who reads a learner's reply (staff alone, everyone, or only staff post). */
  group_replies?: 'staff' | 'everyone' | 'staff_post' | null
}

/** Who reads a message: everyone in the chat, or the organization's staff alone. */
export type MessageAudience = 'all' | 'learner' | 'staff'

/** What a chat shows: everything, one plan, or one of its steps; and everything, what learners read, or staff-only messages. */
export interface ChatFilter { goal_uuid?: string; step_uuid?: string; audience?: MessageAudience }

/** Where a plan talks, for its chat button. */
export interface GoalChat {
  goal_uuid: string
  conversation_uuid: string | null
  title: string | null
  can_post: boolean
  /** Messages per step. */
  counts: Record<string, number>
  count: number
}

/** An assignment's chat: staff and the whole group, in one thread where staff can also write staff-only messages. 'staff' is an older name for the same chat. */
export type ChatAudience = 'staff' | 'group'

/** An assignment's chat, for its chat buttons, with the plan's template steps to filter by. */
export interface CohortChat {
  assignment_uuid: string
  audience: ChatAudience
  conversation_uuid: string | null
  title: string | null
  can_post: boolean
  /** Messages per template step. */
  counts: Record<string, number>
  count: number
  /** The assignment's plan as a chat topic, keyed by the assignment, its steps the template's. */
  topic: ChatTopic
  /** The newest line about each template step (CN-91). */
  latest?: Record<string, { who: string | null; text: string; at: string }>
}

export type MentionOutcome = { user: PersonSummary; status: 'notified' | 'invited' | 'requested' | 'no_access' | 'not_here' }
export type SentMessage = ChatMessage & { mentions: MentionOutcome[]; shared?: Record<string, 'shared' | 'requested' | 'none'> }

/** A plan you tagged from elsewhere that people here can't see yet. */
export interface BlindPlan { goal_uuid: string; title: string; how: 'share' | 'request' | 'none'; people: PersonSummary[] }

/** CN-92: learners' replies go to staff only, to the whole group, or only staff post. */
export type GroupReplies = 'staff' | 'everyone' | 'staff_post'

export interface SendOptions {
  /** The plan, or step, the chat is filtered to: the message is about it. */
  scope?: ChatFilter
  /** Who to share each of your tagged plans with. {} sends without sharing. */
  share?: Record<string, string[]>
  /** Only the organization's staff read it. */
  staffOnly?: boolean
  /** In a plan thread, the room it goes to: Main thread, My team or Staff notes. */
  room?: PlanRoom
}

/** A plan thread's rooms: Main thread (all), My team (team) and Staff notes (staff). */
export type PlanRoom = 'all' | 'team' | 'staff'

export interface ChatCounts { unread: number; requests: number }
export interface ChatList extends ChatCounts { chats: ChatSummary[] }
export type FoundPerson = PersonSummary & { known: boolean }

export const connectKeys = {
  chats: () => connectUrl('/chats'),
  counts: () => connectUrl('/counts'),
  chat: (uuid: string, filter: ChatFilter = {}) => connectUrl(`/chats/${q(uuid)}${filterQuery(filter)}`),
  goalChat: (goalUuid: string) => connectUrl(`/goals/${q(goalUuid)}/chat`),
  portfolioChats: (portfolioUuid: string, itemUuid?: string) => connectUrl(`/portfolios/${q(portfolioUuid)}/chats${itemUuid ? `?item_uuid=${q(itemUuid)}` : ''}`),
  cohortChat: (orgId: number, assignmentUuid: string, audience: ChatAudience) => connectUrl(`/orgs/${orgId}/assignments/${q(assignmentUuid)}/chat?audience=${audience}`),
  groupReplies: (orgId: number, assignmentUuid: string) => connectUrl(`/orgs/${orgId}/assignments/${q(assignmentUuid)}/replies`),
  settings: () => connectUrl('/settings'),
  plans: () => connectUrl('/plans'),
  /** Who can be mentioned in a room (and topic) of a thread: the people who read it (CN-120). */
  mentionable: (uuid: string, room?: string | null, topic?: string | null) => connectUrl(`/chats/${q(uuid)}/mentionable${room || topic ? `?${[room ? `room=${q(room)}` : '', topic ? `topic=${q(topic)}` : ''].filter(Boolean).join('&')}` : ''}`),
  blocked: () => connectUrl('/blocked'),
}

export const connectApi = {
  chats: (token?: string) => request<ChatList>(connectKeys.chats(), token),
  counts: (token?: string) => request<ChatCounts>(connectKeys.counts(), token),
  chat: (uuid: string, token?: string, filter: ChatFilter = {}) => request<Chat>(connectKeys.chat(uuid, filter), token),
  goalChat: (goalUuid: string, token?: string) => request<GoalChat>(connectKeys.goalChat(goalUuid), token),
  /**
   * An assignment's chat for its staff or its whole group, started if needed. Only its staff get
   * the staff chat, and only group assignments have one with the whole group: anyone else gets an
   * error and no chat button. Its messages are read, filtered and sent like any other chat's.
   */
  cohortChat: (orgId: number, assignmentUuid: string, audience: ChatAudience, token?: string) => request<CohortChat>(connectKeys.cohortChat(orgId, assignmentUuid, audience), token),
  /** How learners reply in a group assignment's thread (CN-92). Only its staff read or change it. */
  groupReplies: (orgId: number, assignmentUuid: string, token?: string) => request<{ assignment_uuid: string; replies: GroupReplies }>(connectKeys.groupReplies(orgId, assignmentUuid), token),
  setGroupReplies: (orgId: number, assignmentUuid: string, replies: GroupReplies, token?: string) =>
    request<{ assignment_uuid: string; replies: GroupReplies }>(connectKeys.groupReplies(orgId, assignmentUuid), token, 'PUT', { replies }),
  portfolioChats: (portfolioUuid: string, itemUuid?: string, token?: string) => request<PortfolioChats>(connectKeys.portfolioChats(portfolioUuid, itemUuid), token),
  /** The chat to talk about a portfolio or one item in it, started if needed: the owner names who with. */
  openPortfolioChat: (target: { portfolio_uuid: string; user_uuid?: string; item_uuid?: string }, token?: string) =>
    request<{ conversation_uuid: string; goal_uuid: string; step_uuid: string | null }>(connectUrl('/portfolios/chat'), token, 'POST', target),
  /** What the Connect button on someone's shared portfolio does for you. */
  requestState: (portfolioUuid: string, token?: string) => request<ConnectRequestState>(connectUrl(`/portfolios/${q(portfolioUuid)}/request`), token),
  /** Ask the owner of a shared portfolio to connect, with a short note. */
  askToConnect: (portfolioUuid: string, note: string, token?: string) => request<ConnectRequestState>(connectUrl(`/portfolios/${q(portfolioUuid)}/request`), token, 'POST', { note }),
  openDirect: (target: { handle?: string; user_uuid?: string }, token?: string) => request<Chat>(connectUrl('/chats/direct'), token, 'POST', target),
  send: (uuid: string, body: string, token?: string, options: SendOptions = {}) => request<SentMessage>(connectUrl(`/chats/${q(uuid)}/messages`), token, 'POST', {
    body, goal_uuid: options.scope?.goal_uuid, step_uuid: options.scope?.goal_uuid ? options.scope.step_uuid : undefined, share: options.share, staff_only: options.staffOnly || undefined, room: options.room,
  }),
  plans: (token?: string) => request<ChatTopic[]>(connectKeys.plans(), token),
  mentionable: (uuid: string, token?: string, room?: string | null, topic?: string | null) => request<PersonSummary[]>(connectKeys.mentionable(uuid, room, topic), token),
  /** The chat holding your invitation to a plan (404 when it was sent to another address). */
  invitation: (invitationUuid: string, token?: string) =>
    request<{ conversation_uuid: string; message_uuid: string; state: string }>(connectUrl(`/invitations/${q(invitationUuid)}`), token),
  /** Cheer a message, or take your cheer back. */
  react: (uuid: string, messageUuid: string, token?: string, emoji = '👏') =>
    request<{ message_uuid: string; reactions: Reaction[] }>(connectUrl(`/chats/${q(uuid)}/messages/${q(messageUuid)}/reactions`), token, 'POST', { emoji }),
  read: (uuid: string, token?: string) => request<ChatCounts>(connectUrl(`/chats/${q(uuid)}/read`), token, 'POST'),
  accept: (uuid: string, token?: string) => request<Chat>(connectUrl(`/chats/${q(uuid)}/accept`), token, 'POST'),
  decline: (uuid: string, token?: string) => request<ChatCounts>(connectUrl(`/chats/${q(uuid)}/decline`), token, 'POST'),
  block: (uuid: string, token?: string) => request<ChatCounts>(connectUrl(`/chats/${q(uuid)}/block`), token, 'POST'),
  report: (uuid: string, data: { reason: string; message_uuid?: string; block?: boolean }, token?: string) => request<{ reported: boolean; blocked: boolean }>(connectUrl(`/chats/${q(uuid)}/report`), token, 'POST', data),
  blocked: (token?: string) => request<PersonSummary[]>(connectKeys.blocked(), token),
  unblock: (userUuid: string, token?: string) => request(connectUrl(`/blocked/${q(userUuid)}`), token, 'DELETE'),
  search: (query: string, token?: string) => request<FoundPerson[]>(connectUrl(`/search?q=${q(query)}`), token),
  settings: (token?: string) => request<{ discoverable: boolean }>(connectKeys.settings(), token),
  updateSettings: (discoverable: boolean, token?: string) => request<{ discoverable: boolean }>(connectKeys.settings(), token, 'PUT', { discoverable }),
}
