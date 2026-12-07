'use client'

import React from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { ArrowLeft, Sparkles } from 'lucide-react'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { Skeleton } from '@components/ui/skeleton'
import { useHub } from '@components/Hub/HubContext'
import CoachRooms from '@components/Hub/coach/CoachRooms'
import { useOrg } from '@components/Contexts/OrgContext'
import useAdminStatus from '@components/Hooks/useAdminStatus'
import { useConnectToken } from '@components/Connect/useConnect'
import ThreadList from '@components/Connect/home/ThreadList'
import { getUriWithOrg, routePaths } from '@services/config/config'
import { connectHomeApi, connectHomeKeys, type ThreadKind, type ThreadRoomFilter, type ThreadRow } from '@services/connect/home'

const STORE = 'connect.allThreads.room'
type Narrow = 'all' | 'unread' | 'plans' | 'team' | 'groups'

const NARROW: Array<{ key: Narrow; label: () => string; kinds?: ThreadKind[] }> = [
  { key: 'all', label: () => tr('connect.threads.all', 'All') },
  { key: 'unread', label: () => tr('connect.threads.unread', 'Unread') },
  { key: 'plans', label: () => tr('connect.threads.plans', 'Plans'), kinds: ['plan', 'group_plan'] },
  { key: 'team', label: () => tr('connect.threads.team', 'Your team'), kinds: ['team'] },
  { key: 'groups', label: () => tr('connect.threads.groups', 'Groups'), kinds: ['group', 'inbox'] },
]

/** The narrowing chips: staff have no team in Connect, so they get no Your team chip (FEED-745). */
export const narrowsFor = (staff: boolean) => staff ? NARROW.filter((item) => item.key !== 'team') : NARROW

function readRoom(rooms: ThreadRoomFilter[]): ThreadRoomFilter {
  try {
    const saved = window.localStorage.getItem(STORE) as ThreadRoomFilter | null
    return saved && rooms.includes(saved) ? saved : 'main'
  } catch { return 'main' }
}

/**
 * All threads (CN-12, CN-20): every thread newest first, narrowed to one room at a time. Learners choose
 * Main thread, My team or Coach; staff choose Main thread, Staff only or Coach. Starts on Main thread and
 * keeps the last choice.
 */
export default function AllThreads({ orgslug, staff: staffProp }: { orgslug: string; staff?: boolean }) {
  const token = useConnectToken()
  const org = useOrg() as any
  const hub = useHub()
  const { userRoles } = useAdminStatus()
  const [room, setRoom] = React.useState<ThreadRoomFilter>('main')
  const conversationRoom = room === 'coach' ? null : room
  const { data, error, mutate } = useSWR(token && conversationRoom ? connectHomeKeys.threads(conversationRoom) : null, () => connectHomeApi.threads(conversationRoom!, token), { refreshInterval: 30_000 })
  // Staff of any organization (Admin 1, Staff 2) see Staff only in place of My team (CN-20). The API says so
  // with each list; until it does, the signed-in person's roles in every organization stand in, so a school's
  // staff get their rooms on the main site too, where the current organization isn't their school.
  const [serverStaff, setServerStaff] = React.useState<boolean | undefined>(undefined)
  React.useEffect(() => { if (typeof data?.staff === 'boolean') setServerStaff(data.staff) }, [data?.staff])
  const staff = staffProp ?? serverStaff ?? userRoles.some((item) => [1, 2].includes(Number(item.role?.id)))
  const rooms: ThreadRoomFilter[] = staff ? ['main', 'staff', 'coach'] : ['main', 'team', 'coach']
  React.useEffect(() => setRoom(readRoom(rooms)), [staff]) // eslint-disable-line react-hooks/exhaustive-deps
  const choose = (next: ThreadRoomFilter) => { setRoom(next); try { window.localStorage.setItem(STORE, next) } catch { /* private window */ } }
  const [narrow, setNarrow] = React.useState<Narrow>('all')
  React.useEffect(() => { if (staff && narrow === 'team') setNarrow('all') }, [staff, narrow])
  const label = (key: ThreadRoomFilter) => key === 'main' ? tr('connect.threads.main', 'Main thread') : key === 'team' ? tr('connect.threads.my_team', 'My team') : key === 'staff' ? tr('connect.threads.staff_only', 'Staff only') : tr('connect.threads.coach', 'Coach')
  const filtered = (rows: ThreadRow[]) => {
    const pick = NARROW.find((item) => item.key === narrow)
    if (narrow === 'unread') return rows.filter((row) => row.unread > 0)
    return pick?.kinds ? rows.filter((row) => pick.kinds!.includes(row.context.kind)) : rows
  }
  return <div className="mx-auto w-full max-w-[760px] px-4 pb-24 pt-3 md:px-6 md:pt-8" data-all-threads>
    <header className="mb-4 flex items-center gap-2">
      <Link href={getUriWithOrg(orgslug, routePaths.org.connect())} aria-label={tr('connect.threads.back', 'Back to Connect')} className="grid h-10 w-10 place-items-center rounded-xl hover:bg-foreground/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]"><ArrowLeft size={20} /></Link>
      <h1 className="text-2xl font-black tracking-tight">{tr('connect.threads.title', 'Threads')}</h1>
    </header>
    <div role="radiogroup" aria-label={tr('connect.threads.room', 'Room')} className="grid grid-cols-3 gap-1 rounded-2xl bg-muted p-1">
      {rooms.map((key) => <button key={key} type="button" role="radio" aria-checked={room === key} onClick={() => choose(key)}
        className={cn('flex h-10 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]', room === key ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
        {key === 'coach' ? <Sparkles size={14} aria-hidden="true" /> : null}{label(key)}
      </button>)}
    </div>
    {room === 'coach' ? <div className="mt-4">
      <CoachRooms orgId={org?.id} token={token} onOpenRoom={(context) => hub?.open({ room: context.key })} onOpenChat={(conversation) => hub?.open({ conversation })} />
    </div> : <>
      <div className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0" role="group" aria-label={tr('connect.threads.show', 'Show')}>
        {narrowsFor(staff).map((item) => <button key={item.key} type="button" aria-pressed={narrow === item.key} onClick={() => setNarrow(item.key)}
          className={cn('h-9 shrink-0 rounded-full px-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]', narrow === item.key ? 'bg-foreground text-background' : 'bg-muted text-muted-foreground hover:text-foreground')}>{item.label()}</button>)}
      </div>
      <div className="mt-4">
        {error && !data ? <p className="rounded-2xl border border-border p-6 text-center text-sm text-muted-foreground">{tr('connect.threads.didnt_load', 'Threads didn’t load.')} <button type="button" className="font-semibold underline" onClick={() => mutate()}>{tr('connect.connect_view.try_again', 'Try again')}</button></p>
          : !data ? <Skeleton className="h-80 rounded-3xl" />
          : <ThreadList rows={filtered(data.threads)} orgslug={orgslug} label={label(room)}
            empty={<p className="rounded-3xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">{room === 'team' ? tr('connect.threads.no_team', 'Nothing in My team yet. Talk with your team in a plan’s My team room.') : tr('connect.threads.none', 'No threads here.')}</p>} />}
      </div>
    </>}
  </div>
}
