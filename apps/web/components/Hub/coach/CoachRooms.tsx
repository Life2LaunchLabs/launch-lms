'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { Briefcase, Buildings, ClipboardText, Sparkle, UsersThree, type Icon } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { hubTimestampLabel } from '@services/hub/timestamp'
import {
  coachListRows, coachRoomKeys, getCoachRooms,
  type CoachChat, type CoachContext, type CoachListFilter, type CoachRoomSummary, type CoachRoomsList as RoomsData,
} from '@services/hub/coachRooms'

/** Each kind of context's mark, as the frames draw it: plans green, portfolio red, groups purple, Unfiled Coach purple. */
export const CONTEXT_MARKS: Record<CoachContext['kind'] | 'unfiled', { icon: Icon; tone: string }> = {
  plan: { icon: ClipboardText, tone: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' },
  portfolio: { icon: Briefcase, tone: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300' },
  group: { icon: UsersThree, tone: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300' },
  org: { icon: Buildings, tone: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300' },
  unfiled: { icon: Sparkle, tone: 'bg-purple-100 text-purple-700 dark:bg-purple-500/15 dark:text-purple-300' },
}

export function ContextMark({ kind, size = 'h-10 w-10' }: { kind: CoachContext['kind'] | 'unfiled'; size?: string }) {
  const mark = CONTEXT_MARKS[kind] || CONTEXT_MARKS.unfiled
  const Glyph = mark.icon
  return <span className={cn('grid shrink-0 place-items-center rounded-xl', mark.tone, size)} aria-hidden="true"><Glyph size={18} weight="fill" /></span>
}

/** "Coach: …" or "You: …": the latest line of a chat. */
export function latestLine(latest: CoachChat['latest']): string {
  if (!latest) return ''
  return `${latest.role === 'assistant' ? tr('coach.rooms.coach', 'Coach') : tr('coach.rooms.you', 'You')}: ${latest.text}`
}

const FILTERS: Array<{ key: CoachListFilter; label: () => string }> = [
  { key: 'all', label: () => tr('coach.rooms.all', 'All') },
  { key: 'unfiled', label: () => tr('coach.rooms.unfiled', 'Unfiled') },
  { key: 'plan', label: () => tr('coach.rooms.plans', 'Plans') },
  { key: 'portfolio', label: () => tr('coach.rooms.portfolio', 'Portfolio') },
  { key: 'group', label: () => tr('coach.rooms.groups', 'Groups') },
]

function Row({ kind, title, meta, line, at, disabled, onClick }: { kind: CoachContext['kind'] | 'unfiled'; title: string; meta: string; line: string; at: string; disabled?: boolean; onClick: () => void }) {
  return <li>
    <button type="button" disabled={disabled} onClick={onClick}
      className="flex w-full items-start gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-muted/60 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
      <ContextMark kind={kind} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="min-w-0 flex-1 truncate text-sm font-bold">{title}</span>
          <span className="shrink-0 text-xs text-muted-foreground">{hubTimestampLabel(at)}</span>
        </span>
        <span className="block truncate text-xs text-muted-foreground">{meta}</span>
        {line ? <span className="block truncate text-[13px] text-foreground/80">{line}</span> : null}
      </span>
    </button>
  </li>
}

/**
 * CN-21: the Coach list. Coach rooms by context, newest first, then Unfiled chats; it can be narrowed to Unfiled or
 * one kind of context. Only the learner's own chats are ever in it (CN-74).
 */
export function CoachRoomsList({ list, filter, onFilter, disabled, onOpenRoom, onOpenChat }: {
  list: RoomsData
  filter: CoachListFilter
  onFilter: (filter: CoachListFilter) => void // eslint-disable-line no-unused-vars
  disabled?: boolean
  onOpenRoom: (room: CoachRoomSummary) => void // eslint-disable-line no-unused-vars
  onOpenChat: (chat: CoachChat) => void // eslint-disable-line no-unused-vars
}) {
  const { rooms, unfiled } = coachListRows(list, filter)
  const empty = !rooms.length && !unfiled.length
  const chip = (on: boolean) => cn('flex h-8 shrink-0 items-center rounded-full px-3 text-[13px] font-semibold transition-colors',
    on ? 'bg-foreground text-background' : 'bg-foreground/[0.06] text-foreground/80 hover:bg-foreground/10')
  return <section aria-label={tr('coach.rooms.your_coach_chats', 'Your Coach chats')} className="space-y-3">
    <div role="radiogroup" aria-label={tr('coach.rooms.show', 'Show')} className="-mx-1 flex gap-1.5 overflow-x-auto px-1 [scrollbar-width:none]">
      {FILTERS.map((item) => <button key={item.key} type="button" role="radio" aria-checked={filter === item.key} onClick={() => onFilter(item.key)} className={chip(filter === item.key)}>{item.label()}</button>)}
    </div>
    {empty ? <p className="rounded-2xl border border-border px-4 py-6 text-center text-sm text-muted-foreground">
      {filter === 'all' ? tr('coach.rooms.no_chats_yet', 'No chats with Coach yet. Ask anything above, or start one from a plan.') : tr('coach.rooms.nothing_here', 'Nothing here yet.')}
    </p> : <div className="rounded-2xl border border-border bg-background p-1.5">
      {rooms.length ? <>
        <h3 className="px-2 pb-1 pt-1.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{tr('coach.rooms.in_your_threads', 'In your threads')}</h3>
        <ul>{rooms.map((room) => <Row key={room.context.key} kind={room.context.kind} title={room.context.label} disabled={disabled} at={room.updated_at}
          meta={room.chat_count === 1 ? tr('coach.rooms.one_chat', '1 chat with Coach') : tr('coach.rooms.chats', '{{count}} chats with Coach', { count: room.chat_count })}
          line={latestLine(room.latest)} onClick={() => onOpenRoom(room)} />)}</ul>
      </> : null}
      {unfiled.length ? <>
        <h3 className="px-2 pb-1 pt-1.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{tr('coach.rooms.unfiled_chats', 'Unfiled chats')}</h3>
        <ul>{unfiled.map((chat) => <Row key={chat.conversation_uuid} kind="unfiled" title={chat.title} disabled={disabled} at={chat.updated_at}
          meta={tr('coach.rooms.not_in_a_thread', 'Not in a thread yet')} line={latestLine(chat.latest)} onClick={() => onOpenChat(chat)} />)}</ul>
      </> : null}
    </div>}
  </section>
}

/** The Coach list with its data. ``filter`` starts as given (an All threads view narrowed to Coach passes its own). */
export default function CoachRooms({ orgId, token, disabled, initialFilter = 'all', refreshKey = 0, onOpenRoom, onOpenChat }: {
  orgId?: number
  token?: string
  disabled?: boolean
  initialFilter?: CoachListFilter
  /** Changes when a chat was sent or tagged, so the list reloads. */
  refreshKey?: number
  onOpenRoom: (context: CoachContext) => void // eslint-disable-line no-unused-vars
  onOpenChat: (conversationUuid: string) => void // eslint-disable-line no-unused-vars
}) {
  const [filter, setFilter] = useState<CoachListFilter>(initialFilter)
  const { data, error, isLoading } = useSWR(orgId && token ? [coachRoomKeys.rooms(orgId), refreshKey] : null, () => getCoachRooms(orgId as number, token as string))
  if (error) return <p className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">{tr('coach.rooms.could_not_load', 'Your Coach chats could not be loaded.')}</p>
  if (!data) return isLoading ? <p className="px-2 py-3 text-sm text-muted-foreground" role="status">{tr('coach.rooms.loading', 'Loading your Coach chats…')}</p> : null
  return <CoachRoomsList list={data} filter={filter} onFilter={setFilter} disabled={disabled}
    onOpenRoom={(room) => onOpenRoom(room.context)} onOpenChat={(chat) => onOpenChat(chat.conversation_uuid)} />
}
