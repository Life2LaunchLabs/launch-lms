import type { PersonSummary } from '@services/goals/types'
import { connectUrl, request, type ChatMessage } from './connect'
import type { OrgSummary } from './home'

const q = encodeURIComponent

/** One topic in an organization's inbox (CN-60): who answered, how many messages, the newest line and unread. */
export interface InboxTopicRow {
  topic_uuid: string
  title: string
  count: number
  unread: number
  answered_by: string[]
  latest: { who: string | null; mine: boolean; text: string } | null
  time: string
}

/** An organization's inbox (TH-2): who reads it and its topics, newest first. */
export interface Inbox {
  conversation_uuid: string
  org: OrgSummary | null
  learner: PersonSummary | null
  is_learner: boolean
  topics: InboxTopicRow[]
  /** Messages from before topics, kept together. */
  earlier: number
  readers: string
}

export interface InboxTopic {
  conversation_uuid: string
  topic_uuid: string | null
  title: string
  readers: string
  messages: ChatMessage[]
  can_post: boolean
}

export const EARLIER = 'earlier'

export const topicKeys = {
  inbox: (conversationUuid: string) => connectUrl(`/inboxes/${q(conversationUuid)}`),
  topic: (conversationUuid: string, topicUuid: string) => connectUrl(`/inboxes/${q(conversationUuid)}/topics/${q(topicUuid)}`),
}

export const topicApi = {
  inbox: (conversationUuid: string, token?: string) => request<Inbox>(topicKeys.inbox(conversationUuid), token),
  topic: (conversationUuid: string, topicUuid: string, token?: string) => request<InboxTopic>(topicKeys.topic(conversationUuid, topicUuid), token),
  start: (conversationUuid: string, body: string, token?: string) => request<InboxTopic>(connectUrl(`/inboxes/${q(conversationUuid)}/topics`), token, 'POST', { body }),
  reply: (conversationUuid: string, topicUuid: string, body: string, token?: string) =>
    request<ChatMessage>(connectUrl(`/inboxes/${q(conversationUuid)}/topics/${q(topicUuid)}/messages`), token, 'POST', { body }),
}
