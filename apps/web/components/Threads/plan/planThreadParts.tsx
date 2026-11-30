'use client'

import React from 'react'
import { Check, ChevronDown, Lock, MessagesSquare, Search, ShieldCheck, Sparkles, Users, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@components/ui/dropdown-menu'
import EditSheet from '@components/Goals/edit/EditSheet'
import { StepStatusMark, stepStatusLabel, type StepItemStatus } from '@components/Threads/library/StepItem'
import type { PlanRoom } from '@services/connect/connect'
import type { PlanThreadRoom, PlanThreadStep } from '@services/connect/planThread'

/** A plan step's status, in the words the step item uses. */
export function stepItemStatus(status: string): StepItemStatus {
  if (status === 'completed' || status === 'excused') return 'done'
  if (status === 'submitted') return 'submitted'
  if (status === 'changes_requested') return 'changes'
  if (status === 'in_progress') return 'active'
  return 'open'
}

export const ROOM_ICON: Record<PlanRoom, React.ElementType> = { all: MessagesSquare, team: Users, staff: ShieldCheck }

/** Names joined for a sentence: "Ms. Rivera", "Ms. Rivera and Mom", "Ms. Rivera, Mom and 2 more". */
export function names(list: string[], max = 3) {
  if (!list.length) return ''
  if (list.length === 1) return list[0]
  const shown = list.slice(0, max)
  const rest = list.length - shown.length
  if (rest > 0) return `${shown.join(', ')} ${tr('threads.plan.and_more', 'and {{count}} more', { count: rest })}`
  return `${shown.slice(0, -1).join(', ')} ${tr('threads.plan.and', 'and')} ${shown[shown.length - 1]}`
}

/** What a room is, under its name in the room menu. */
export function roomLine(room: PlanThreadRoom, viewerId: number | undefined, orgName?: string | null) {
  const others = room.people.filter((person) => person.id !== viewerId).map((person) => person.name)
  if (room.key === 'team') return others.length ? tr('threads.plan.team_line', 'An aside with {{names}}', { names: names(others) }) : tr('threads.plan.team_empty', 'Just you until you give someone on your team this plan')
  if (room.key === 'staff') return tr('threads.plan.staff_line', 'Staff on this plan. The learner never sees it')
  return orgName ? tr('threads.plan.main_line', 'You and {{org}} staff on this plan', { org: orgName }) : names(others)
}

/** The room chip and its menu (CN-31), with this plan's Coach room last (CN-72). One room and no Coach: just its name, no choice. */
export function RoomPicker({ rooms, room, onRoom, unread, viewerId, orgName, onCoach }: {
  rooms: PlanThreadRoom[]
  room: PlanRoom
  onRoom: (room: PlanRoom) => void // eslint-disable-line no-unused-vars
  unread: Partial<Record<PlanRoom, number>>
  viewerId?: number
  orgName?: string | null
  /** Opens Coach on this plan, when Coach is there to open. */
  onCoach?: () => void
}) {
  const current = rooms.find((item) => item.key === room) || rooms[0]
  if (!current) return null
  const Icon = ROOM_ICON[current.key]
  const othersUnread = rooms.some((item) => item.key !== room && (unread[item.key] || 0) > 0)
  const chip = <>
    <Icon size={15} aria-hidden="true" /><span>{current.name}</span>
    {othersUnread ? <span className="h-1.5 w-1.5 rounded-full bg-blue-600 dark:bg-blue-400" aria-label={tr('threads.plan.unread_elsewhere', 'New messages in another room')} /> : null}
  </>
  const shell = 'flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-muted px-3 text-[13px] font-semibold'
  if (rooms.length < 2 && !onCoach) return <span className={shell}>{chip}</span>
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <button type="button" className={cn(shell, 'hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]')} aria-label={tr('threads.plan.room_is', 'Room: {{room}}. Change room', { room: current.name })}>
        {chip}<ChevronDown size={14} className="opacity-60" aria-hidden="true" />
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start" className="w-80">
      {rooms.map((item) => {
        const ItemIcon = ROOM_ICON[item.key]
        return <DropdownMenuItem key={item.key} onSelect={() => onRoom(item.key)} className="flex items-start gap-3 py-2.5">
          <ItemIcon size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">{item.name}</span>
            <span className="block truncate text-xs text-muted-foreground">{roomLine(item, viewerId, orgName)}</span>
          </span>
          {item.key === room ? <Check size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> : (unread[item.key] || 0) > 0 ? <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-blue-600 dark:bg-blue-400" aria-label={tr('threads.plan.new', 'New')} /> : null}
        </DropdownMenuItem>
      })}
      {onCoach ? <>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onCoach} className="flex items-start gap-3 py-2.5">
          <Sparkles size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">{tr('threads.plan.coach', 'Coach')}</span>
            <span className="block truncate text-xs text-muted-foreground">{tr('threads.plan.coach_line', 'Your chats with Coach about this plan. Only you see them')}</span>
          </span>
        </DropdownMenuItem>
      </> : null}
    </DropdownMenuContent>
  </DropdownMenu>
}

/** The step chip: All steps with how many have news, or the chosen step with an x back to all (CN-31, CN-36). */
export function StepChip({ steps, step, room, onPick, onClear }: {
  steps: PlanThreadStep[]
  step: string | null
  room: PlanRoom
  onPick: () => void
  onClear: () => void
}) {
  const chosen = step ? steps.find((item) => item.step_uuid === step) : undefined
  if (chosen) return <span className="flex h-9 min-w-0 shrink items-center gap-1 rounded-full bg-foreground py-1 pl-3 pr-1 text-[13px] font-semibold text-background">
    <button type="button" onClick={onPick} className="min-w-0 truncate rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-background" aria-label={tr('threads.plan.step_is', 'Step: {{title}}. Change step', { title: chosen.title })}>{chosen.title}</button>
    <button type="button" onClick={onClear} aria-label={tr('threads.plan.all_steps_back', 'Back to all steps')} className="grid h-7 w-7 shrink-0 place-items-center rounded-full hover:bg-background/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-background"><X size={14} /></button>
  </span>
  const news = steps.filter((item) => (item.rooms[room]?.unread || 0) > 0).length
  return <button type="button" onClick={onPick} className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-border px-3 text-[13px] font-semibold hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]">
    {tr('threads.plan.all_steps', 'All steps')}
    {news ? <span className="grid h-5 min-w-5 place-items-center rounded-full bg-blue-600 px-1.5 text-[11px] font-bold text-white dark:bg-blue-500" aria-label={tr('threads.plan.steps_with_news', '{{count}} steps with new messages', { count: news })}>{news}</span> : null}
    <ChevronDown size={14} className="opacity-60" aria-hidden="true" />
  </button>
}

function count(n: number) {
  return n === 1 ? tr('threads.plan.one_message', '1 message') : tr('threads.plan.n_messages', '{{count}} messages', { count: n })
}

/** Choosing a step: search, status and unread, the ones with talk in this room first, active steps first (CN-37). */
export function StepPickerSheet({ open, onOpenChange, title, steps, step, room, onStep }: {
  open: boolean
  onOpenChange: (open: boolean) => void // eslint-disable-line no-unused-vars
  title: string
  steps: PlanThreadStep[]
  step: string | null
  room: PlanRoom
  onStep: (step: string | null) => void // eslint-disable-line no-unused-vars
}) {
  const [query, setQuery] = React.useState('')
  React.useEffect(() => { if (!open) setQuery('') }, [open])
  const found = steps.filter((item) => item.title.toLowerCase().includes(query.trim().toLowerCase()))
  const talked = found.filter((item) => (item.rooms[room]?.count || 0) > 0)
  const row = (item: PlanThreadStep) => {
    const here = item.rooms[room] || { count: 0, unread: 0 }
    const status = stepItemStatus(item.status)
    return <li key={item.step_uuid}>
      <button type="button" onClick={() => { onStep(item.step_uuid); onOpenChange(false) }} aria-current={item.step_uuid === step ? 'true' : undefined}
        className={cn('flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]', item.step_uuid === step && 'bg-muted')}>
        <StepStatusMark status={status} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{item.title}</span>
          <span className="block truncate text-xs text-muted-foreground">{[stepStatusLabel(status), here.count ? count(here.count) : null, item.due_date ? tr('threads.plan.due', 'due {{date}}', { date: new Date(item.due_date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) }) : null].filter(Boolean).join(' · ')}</span>
        </span>
        {here.unread ? <span className="grid h-5 min-w-5 place-items-center rounded-full bg-blue-600 px-1.5 text-[11px] font-bold text-white dark:bg-blue-500" aria-label={tr('threads.plan.n_unread', '{{count}} unread', { count: here.unread })}>{here.unread}</span> : null}
      </button>
    </li>
  }
  return <EditSheet open={open} onOpenChange={onOpenChange} color="" title={tr('threads.plan.steps_in', 'Steps in {{title}}', { title })}>
    <label className="flex h-10 items-center gap-2 rounded-xl bg-muted px-3 text-sm">
      <Search size={15} className="text-muted-foreground" aria-hidden="true" />
      <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={tr('threads.plan.search_steps', 'Search {{count}} steps', { count: steps.length })}
        aria-label={tr('threads.plan.search_steps_label', 'Search steps')} className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground" />
    </label>
    <ul className="-mx-2 flex flex-col">
      <li><button type="button" onClick={() => { onStep(null); onOpenChange(false) }} className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left text-sm font-semibold hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]">
        <span className="grid w-[18px] place-items-center">{step ? null : <Check size={15} aria-hidden="true" />}</span>{tr('threads.plan.all_steps', 'All steps')}
      </button></li>
      {talked.length ? <li className="px-2 pt-3 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{tr('threads.plan.with_activity', 'With activity')}</li> : null}
      {talked.map(row)}
      <li className="px-2 pt-3 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{tr('threads.plan.every_step', 'All steps')}</li>
      {found.filter((item) => !talked.includes(item)).map(row)}
      {!found.length ? <li className="px-2 py-4 text-sm text-muted-foreground">{tr('threads.plan.no_steps_match', 'No steps match')}</li> : null}
    </ul>
  </EditSheet>
}

/** Above a room's messages: who reads it when that isn't obvious (My team, Staff notes). */
export function RoomNotice({ room, stepTitle, orgName, others }: { room: PlanRoom; stepTitle?: string; orgName?: string | null; others: string[] }) {
  if (room === 'all') return null
  const org = orgName || tr('threads.plan.the_org', 'the organization')
  const text = room === 'team'
    ? stepTitle ? tr('threads.plan.team_on_step', 'My team on {{step}}. {{org}} can’t see it.', { step: stepTitle, org }) : others.length ? tr('threads.plan.team_notice', 'An aside with {{names}}. {{org}} can’t see it.', { names: names(others), org }) : tr('threads.plan.team_notice_empty', 'Your team’s room for this plan. {{org}} can’t see it.', { org })
    : tr('threads.plan.staff_notice', 'Staff notes. The learner and their team never see this room.')
  return <p className="mx-3 mt-3 flex items-start gap-2 rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground sm:mx-5"><Lock size={13} className="mt-px shrink-0" aria-hidden="true" />{text}</p>
}
