import type { PersonSummary } from '@services/goals/types'
import { connectUrl, request, type ChatMessage } from './connect'

const q = encodeURIComponent

/** Someone on the learner's team, or waiting to accept (TH-3, CN-50, CN-51). */
export interface TeamMember {
  user: PersonSummary
  /** How the learner describes them: a parent, a mentor. */
  label: string
  /** What they see, in a few words. */
  sees: string
  /** When they were invited, while they haven't accepted. */
  invited: string | null
  /** An address with no account yet: the invitation waits until they sign up with it (CN-50). */
  email_only?: boolean
}

export interface YourTeam { members: TeamMember[]; waiting: TeamMember[]; notice: string; thread_uuid: string | null }

export type PlanLevel = 'off' | 'view' | 'comment'

/** What one member sees (CN-53): the private portfolio and each of the learner's plans. */
export interface MemberAccess {
  user: PersonSummary
  label: string
  portfolio: { see: boolean; comment: boolean }
  plans: Array<{ goal_uuid: string; title: string; line: string; level: PlanLevel; icon?: string | null }>
}

/** A team the viewer was invited onto and hasn't answered. */
export interface TeamInvitation { learner: PersonSummary; invited: string }

/** One topic in a team thread (CN-52). */
export interface TeamTopicRow {
  topic_uuid: string
  title: string
  everyone: boolean
  /** Who's in it: "everyone", or "you and Mom". */
  who: string
  people: PersonSummary[]
  count: number
  unread: number
  latest: { who: string | null; mine: boolean; text: string } | null
  time: string
}

/** A message in a team thread; someone taken off the team keeps their messages, marked (CN-55). */
export type TeamMessage = ChatMessage & { former?: boolean }

export interface TeamThread {
  conversation_uuid: string
  title: string
  learner: PersonSummary | null
  is_learner: boolean
  members: Array<PersonSummary & { label: string }>
  topics: TeamTopicRow[]
  messages: TeamMessage[]
  can_post: boolean
  notice: string
}

export interface TeamTopic {
  conversation_uuid: string
  topic_uuid: string
  title: string
  everyone: boolean
  people: PersonSummary[]
  notice: string
  messages: TeamMessage[]
  can_post: boolean
}

export const teamKeys = {
  team: () => connectUrl('/team'),
  access: (userUuid: string) => connectUrl(`/team/members/${q(userUuid)}/access`),
  thread: (conversationUuid: string) => connectUrl(`/team/threads/${q(conversationUuid)}`),
  topic: (conversationUuid: string, topicUuid: string) => connectUrl(`/team/threads/${q(conversationUuid)}/topics/${q(topicUuid)}`),
}

export const teamApi = {
  team: (token?: string) => request<YourTeam>(teamKeys.team(), token),
  invite: (handle: string, token?: string) => request<YourTeam>(connectUrl('/team/invitations'), token, 'POST', { handle }),
  resend: (userUuid: string, token?: string) => request<YourTeam>(connectUrl(`/team/members/${q(userUuid)}/resend`), token, 'POST'),
  remove: (userUuid: string, token?: string) => request<YourTeam>(connectUrl(`/team/members/${q(userUuid)}`), token, 'DELETE'),
  answer: (learnerUuid: string, accept: boolean, token?: string) =>
    request<{ invitations: TeamInvitation[]; accepted: boolean }>(connectUrl(`/team/invitations/${q(learnerUuid)}/answer`), token, 'POST', { accept }),
  access: (userUuid: string, token?: string) => request<MemberAccess>(teamKeys.access(userUuid), token),
  setPortfolio: (userUuid: string, see: boolean, comment: boolean, token?: string) =>
    request<MemberAccess>(connectUrl(`/team/members/${q(userUuid)}/portfolio`), token, 'PUT', { see, comment }),
  setPlan: (userUuid: string, goalUuid: string, level: PlanLevel, token?: string) =>
    request<MemberAccess>(connectUrl(`/team/members/${q(userUuid)}/plans/${q(goalUuid)}`), token, 'PUT', { level }),
  withMember: (userUuid: string, token?: string) => request<{ conversation_uuid: string; topic_uuid: string }>(connectUrl(`/team/with/${q(userUuid)}`), token, 'POST'),
  thread: (conversationUuid: string, token?: string) => request<TeamThread>(teamKeys.thread(conversationUuid), token),
  topic: (conversationUuid: string, topicUuid: string, token?: string) => request<TeamTopic>(teamKeys.topic(conversationUuid, topicUuid), token),
  startTopic: (conversationUuid: string, title: string, memberUuids: string[], token?: string) =>
    request<TeamTopic>(connectUrl(`/team/threads/${q(conversationUuid)}/topics`), token, 'POST', { title, member_uuids: memberUuids }),
  post: (conversationUuid: string, body: string, topicUuid: string | null, token?: string) =>
    request<ChatMessage>(connectUrl(`/team/threads/${q(conversationUuid)}/messages`), token, 'POST', { body, topic_uuid: topicUuid }),
}
