'use client'

import useSWR from 'swr'
import { ArrowLeft, CaretRight, Sparkle, X } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { hubTimestampDate } from '@services/hub/timestamp'
import { coachRoomKeys, getCoachRoom, type CoachChat, type CoachContext, type CoachRoomDetail } from '@services/hub/coachRooms'
import { ContextMark, latestLine } from './CoachRooms'

function dayLabel(value: string): string {
  const date = hubTimestampDate(value)
  const today = new Date()
  const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1)
  if (date.toDateString() === today.toDateString()) return tr('coach.room.today', 'Today')
  if (date.toDateString() === yesterday.toDateString()) return tr('coach.room.yesterday', 'Yesterday')
  const withinWeek = today.getTime() - date.getTime() < 6 * 24 * 3600 * 1000
  return date.toLocaleDateString([], withinWeek ? { weekday: 'long' } : { month: 'short', day: 'numeric', year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric' })
}

/** A room's chats oldest to newest, as a chat reads, with a day label wherever the day changes. */
export function roomTimeline(chats: CoachChat[]): Array<{ day: string | null; chat: CoachChat }> {
  const ordered = [...chats].sort((a, b) => hubTimestampDate(a.updated_at).getTime() - hubTimestampDate(b.updated_at).getTime())
  let last = ''
  return ordered.map((chat) => {
    const day = dayLabel(chat.updated_at)
    const shown = day === last ? null : day
    last = day
    return { day: shown, chat }
  })
}

/**
 * The bar over a context's Coach room (CN-72): where you are, and either all of the room's chats or the chat that is
 * open, which takes the step's place; from a chat, every chat in the room is one step away.
 */
export function CoachRoomBar({ context, chatTitle, chatCount, onBack, onAllChats }: {
  context: CoachContext
  chatTitle?: string | null
  chatCount?: number
  /** Leaves the room for the Coach list. Left out inside a thread, where the thread's own back applies. */
  onBack?: () => void
  onAllChats: () => void
}) {
  return <div role="group" aria-label={tr('coach.room.where_you_are', 'Where you are in Coach')} className="flex items-center gap-2">
    {onBack ? <button type="button" onClick={onBack} aria-label={tr('coach.room.back_to_coach', 'Back to all Coach chats')} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><ArrowLeft size={18} /></button> : null}
    <ContextMark kind={context.kind} size="h-8 w-8" />
    <span className="min-w-0 flex-1 truncate text-sm font-bold">{context.label}</span>
    {chatTitle ? <span className="flex h-9 min-w-0 max-w-[48%] items-center gap-1 rounded-full bg-foreground py-1 pl-3 pr-1 text-[13px] font-semibold text-background">
      <span className="truncate">{chatTitle}</span>
      <button type="button" onClick={onAllChats} aria-label={tr('coach.room.all_chats_about', 'All chats about {{label}}', { label: context.label })} title={tr('coach.room.all_chats', 'All chats')} className="grid h-7 w-7 shrink-0 place-items-center rounded-full hover:bg-background/20"><X size={14} weight="bold" /></button>
    </span> : <span className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-border px-3 text-[13px] font-semibold">
      {tr('coach.room.all_chats', 'All chats')}{chatCount ? <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[var(--org-primary-color,#2563eb)] px-1.5 text-[11px] font-bold text-white">{chatCount}</span> : null}
    </span>}
  </div>
}

/** CN-71: one context's Coach room, holding many chats. The composer below starts a new one in a single step. */
export function CoachRoomView({ room, disabled, onOpenChat }: {
  room: CoachRoomDetail
  disabled?: boolean
  onOpenChat: (conversationUuid: string) => void // eslint-disable-line no-unused-vars
}) {
  const timeline = roomTimeline(room.chats)
  return <div className="space-y-3">
    <p className="flex items-start gap-2 rounded-xl bg-foreground/[0.05] px-3 py-2.5 text-[13px] text-muted-foreground">
      <Sparkle size={14} weight="fill" className="mt-0.5 shrink-0" aria-hidden="true" />
      {room.chats.length
        ? tr('coach.room.intro', 'Your chats with Coach about {{label}}. Only you see them. Start a new one anytime.', { label: room.context.label })
        : tr('coach.room.intro_empty', 'No chats with Coach about {{label}} yet. Only you see them. Start one below.', { label: room.context.label })}
    </p>
    <ol className="space-y-3">
      {timeline.map(({ day, chat }) => <li key={chat.conversation_uuid} className="space-y-3">
        {day ? <p className="text-center text-xs font-medium text-muted-foreground">{day}</p> : null}
        <article className="rounded-2xl border border-border bg-background p-3.5">
          <h3 className="truncate text-[15px] font-bold">{chat.title}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {chat.message_count === 1 ? tr('coach.room.one_message', 'Chat · 1 message') : tr('coach.room.messages', 'Chat · {{count}} messages', { count: chat.message_count })}
          </p>
          {chat.latest ? <p className="mt-2 truncate rounded-xl bg-foreground/[0.05] px-3 py-2 text-[13px]">{latestLine(chat.latest)}</p> : null}
          <button type="button" disabled={disabled} onClick={() => onOpenChat(chat.conversation_uuid)}
            className={cn('mt-2 inline-flex items-center gap-1 rounded-md text-[13px] font-semibold text-[var(--org-primary-color,#2563eb)] hover:underline disabled:opacity-50')}>
            {tr('coach.room.open_chat', 'Open chat')}<CaretRight size={12} weight="bold" aria-hidden="true" />
          </button>
        </article>
      </li>)}
    </ol>
  </div>
}

/** A context's Coach room with its data; usable in the Coach panel and inside a thread's Coach room. */
export default function CoachRoom({ orgId, token, contextKey, disabled, refreshKey = 0, onOpenChat, onLoaded }: {
  orgId?: number
  token?: string
  contextKey: string
  disabled?: boolean
  refreshKey?: number
  onOpenChat: (conversationUuid: string) => void // eslint-disable-line no-unused-vars
  onLoaded?: (room: CoachRoomDetail) => void // eslint-disable-line no-unused-vars
}) {
  const { data, error } = useSWR(orgId && token ? [coachRoomKeys.room(orgId, contextKey), refreshKey] : null, () => getCoachRoom(orgId as number, contextKey, token as string), { onSuccess: onLoaded })
  if (error) return <p className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">{error?.status === 404 ? tr('coach.room.not_found', 'This Coach room isn’t available.') : tr('coach.room.could_not_load', 'These chats could not be loaded.')}</p>
  if (!data) return <p className="px-2 py-3 text-sm text-muted-foreground" role="status">{tr('coach.room.loading', 'Loading chats…')}</p>
  return <CoachRoomView room={data} disabled={disabled} onOpenChat={onOpenChat} />
}
