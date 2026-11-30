'use client'

import type { CoachContext } from '@services/hub/coachRooms'
import HubHomeStack from './HubHomeStack'
import CoachRooms from '../coach/CoachRooms'

/** What the coach shows before a conversation: what to do next, ways to start, and your Coach rooms and chats (CN-21). */
export default function HubHome({ orgslug, orgId, token, disabled, roomsRefresh, onOpenRoom, onSelect, onPick }: {
  orgslug: string
  orgId?: number
  token?: string
  disabled: boolean
  roomsRefresh: number
  /* eslint-disable no-unused-vars */
  onOpenRoom: (context: CoachContext) => void
  onSelect: (uuid: string) => void
  onPick: (message: string) => void
  /* eslint-enable no-unused-vars */
}) {
  return <>
    <HubHomeStack orgslug={orgslug} token={token} disabled={disabled} onPick={onPick} />
    <div className="border-t border-border pt-5 pb-2">
      <CoachRooms orgId={orgId} token={token} disabled={disabled} refreshKey={roomsRefresh} onOpenRoom={onOpenRoom} onOpenChat={onSelect} />
    </div>
  </>
}
