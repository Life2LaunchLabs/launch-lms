import { getAPIUrl } from '@services/config/config'
import { RequestBodyWithAuthHeader, errorHandling } from '@services/utils/ts/requests'
import type { CoachContext } from './advisor'

export type { CoachContext } from './advisor'

/** One chat as a Coach room lists it: its title, how long it is, its latest line and its tags. */
export type CoachChat = {
  conversation_uuid: string
  title: string
  created_at: string
  updated_at: string
  message_count: number
  latest: { role: 'user' | 'assistant'; text: string } | null
  contexts: CoachContext[]
}

/** A context's Coach room as the Coach list shows it (CN-21). */
export type CoachRoomSummary = {
  context: CoachContext
  chat_count: number
  updated_at: string
  latest: CoachChat['latest']
  latest_title: string
}

export type CoachRoomsList = { rooms: CoachRoomSummary[]; unfiled: CoachChat[] }
export type CoachRoomDetail = { context: CoachContext; chats: CoachChat[] }

const url = (orgId: number, path: string) => `${getAPIUrl()}hub/${path}${path.includes('?') ? '&' : '?'}org_id=${encodeURIComponent(orgId)}`

async function request<T>(path: string, orgId: number, token: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(url(orgId, path), RequestBodyWithAuthHeader(method, body ?? null, null, token))
  return errorHandling(response)
}

export const coachRoomKeys = {
  rooms: (orgId: number) => url(orgId, 'coach/rooms'),
  room: (orgId: number, key: string) => url(orgId, `coach/rooms/${encodeURIComponent(key)}`),
  contexts: (orgId: number) => url(orgId, 'coach/contexts'),
}

/** Your Coach rooms by context, newest first, then your Unfiled chats. */
export const getCoachRooms = (orgId: number, token: string) => request<CoachRoomsList>('coach/rooms', orgId, token)
/** One of your contexts' Coach room and your chats in it, newest first. */
export const getCoachRoom = (orgId: number, key: string, token: string) => request<CoachRoomDetail>(`coach/rooms/${encodeURIComponent(key)}`, orgId, token)
/** What a chat can be tagged with. */
export const getCoachContexts = (orgId: number, token: string) => request<CoachContext[]>('coach/contexts', orgId, token)
/** Replaces a chat's tags; the chat stays where it is. */
export const setCoachChatContexts = (orgId: number, conversationUuid: string, keys: string[], token: string) =>
  request<{ conversation_uuid: string; contexts: CoachContext[] }>(`conversations/${encodeURIComponent(conversationUuid)}/contexts`, orgId, token, 'PUT', { contexts: keys })

/** What the Coach list can be narrowed to (the frame's chips). */
export type CoachListFilter = 'all' | 'unfiled' | 'plan' | 'portfolio' | 'group'

/** The rows the Coach list shows for a filter: rooms by context, newest first, then Unfiled chats (CN-21). */
export function coachListRows(list: CoachRoomsList, filter: CoachListFilter): { rooms: CoachRoomSummary[]; unfiled: CoachChat[] } {
  if (filter === 'unfiled') return { rooms: [], unfiled: list.unfiled }
  const rooms = filter === 'all' ? list.rooms : list.rooms.filter((room) => room.context.kind === filter)
  return { rooms, unfiled: filter === 'all' ? list.unfiled : [] }
}

/** The new-chat prompt a room's composer shows, by what the context is. */
export function newChatPlaceholder(context: CoachContext): string {
  if (context.kind === 'plan') return 'Start a new chat about this plan'
  if (context.kind === 'portfolio') return 'Start a new chat about your portfolio'
  if (context.kind === 'group') return 'Start a new chat about this group'
  return 'Start a new chat about this organization'
}

/** A plan's context key: what a chat started from the plan, one of its steps or a Coach note on it is tagged with (CN-75). */
export const planContext = (goalUuid: string) => `plan:${goalUuid}`

/**
 * The context a chat being sent now was started from, if it is a new chat started outside a room (CN-75). A chat in a
 * room starts with the room's tag instead (CN-71), an open chat keeps its tags, and one from Coach's home starts Unfiled.
 */
export function newChatStart(conversationUuid: string | null, roomKey: string | null, start: string | null): string | undefined {
  return !conversationUuid && !roomKey && start ? start : undefined
}
