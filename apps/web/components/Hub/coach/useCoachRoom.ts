'use client'

import { useState } from 'react'
import { tr } from '@/lib/tr'
import { newChatPlaceholder, setCoachChatContexts, type CoachContext, type CoachRoomDetail } from '@services/hub/coachRooms'

/**
 * The Coach panel's place among the learner's Coach rooms: the context's room it is in (CN-71), the open chat's tags
 * (CN-73) and a counter that tells the Coach list and rooms to reload after a chat was sent or tagged.
 */
export default function useCoachRoom({ orgId, token, onError }: { orgId?: number; token?: string; onError: (message: string) => void }) { // eslint-disable-line no-unused-vars
  const [roomKey, setRoomKey] = useState<string | null>(null)
  const [roomContext, setRoomContext] = useState<CoachContext | null>(null)
  const [roomChatCount, setRoomChatCount] = useState(0)
  const [chatTags, setChatTags] = useState<CoachContext[]>([])
  const [refresh, setRefresh] = useState(0)

  const openRoom = (key: string | null, context: CoachContext | null = null) => {
    setRoomKey(key); setRoomContext(context && context.key === key ? context : null); setRoomChatCount(0)
  }
  const roomLoaded = (room: CoachRoomDetail) => { setRoomContext(room.context); setRoomChatCount(room.chats.length) }
  const changed = () => setRefresh((value) => value + 1)
  /** The tags a new chat sent now starts with: the room's, so starting one there is one step. */
  const newChatTags = (conversationUuid: string | null) => !conversationUuid && roomKey ? [roomKey] : []
  /** After a send: a chat just started in the room carries its tag. */
  const sent = (startedInRoom: boolean) => { if (startedInRoom && roomContext) setChatTags([roomContext]); changed() }
  const saveTags = async (conversationUuid: string | null, keys: string[], stillOpen: () => boolean) => {
    if (!conversationUuid || !orgId || !token) return
    try {
      const saved = await setCoachChatContexts(orgId, conversationUuid, keys, token)
      if (stillOpen()) setChatTags(saved.contexts)
      changed()
    } catch (error: any) {
      onError(error?.message || tr('coach.tags.could_not_save', 'The tags could not be saved.'))
    }
  }
  // Before the room has loaded, its kind is known from the key and the label is still empty.
  const barContext: CoachContext | null = roomKey ? roomContext || { key: roomKey, kind: roomKey.split(':')[0] as CoachContext['kind'], label: '' } : null
  /** What the composer asks for in a room before a chat starts. */
  const placeholder = roomContext ? newChatPlaceholder(roomContext) : undefined
  return { placeholder, roomKey, roomContext, roomChatCount, chatTags, setChatTags, refresh, openRoom, roomLoaded, newChatTags, sent, saveTags, barContext }
}
