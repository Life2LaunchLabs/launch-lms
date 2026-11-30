'use client'

import React from 'react'
import Link from 'next/link'
import { ClipboardList, MessagesSquare, Plus, User, Users } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Skeleton } from '@components/ui/skeleton'
import { PersonAvatar } from '@components/Goals/share/PersonAvatar'
import { PlanCover } from '@components/Plans/shared/PlanCover'
import StatusBar from '@components/Assignments/StatusBar'
import { chatTime } from '@components/Connect/ConnectView'
import { threadHref } from '@components/Admin/People/PeopleList'
import { useStaffHome } from '@components/Admin/People/usePeople'
import { getUriWithOrg, routePaths } from '@services/config/config'
import type { HomeAssignment, HomeRecent, StaffHome as Home } from '@services/school/threads'
import { NeedChips, assignmentLine, homeTarget } from './homeParts'

const card = 'rounded-2xl border border-border bg-card'
const heading = 'text-lg font-bold tracking-tight'

/**
 * A staff member's Connect home (CN-80): their staff threads, then their assignments with what waits
 * on them (CN-81), then the threads they most recently acted in (CN-82). On a phone it's the first
 * screen of Connect, with the full list one tap away.
 */
export default function StaffHome({ orgslug, onList }: { orgslug: string; /** On a phone: show the full list. */ onList?: () => void }) {
  const { data, error, mutate } = useStaffHome()
  return <div className="mx-auto flex w-full max-w-[760px] flex-col gap-7 px-4 pb-10 pt-5 md:px-6 md:pt-8">
    <div className="flex items-center justify-between gap-3">
      <h1 className="text-3xl font-black tracking-tight">Connect</h1>
      {onList ? <button type="button" onClick={onList} aria-label="All threads" title="All threads"
        className="grid h-10 w-10 place-items-center rounded-full text-foreground md:hidden hover:bg-foreground/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]"><MessagesSquare size={20} /></button> : null}
    </div>
    {error && !data ? <p className="text-sm text-muted-foreground">Your Connect home didn&rsquo;t load. <button type="button" className="font-semibold underline" onClick={() => mutate()}>Try again</button></p>
      : !data ? <HomeSkeleton />
      : <>
        <StaffCard orgslug={orgslug} staff={data.staff} />
        <Assignments orgslug={orgslug} items={data.assignments} />
        <Recent orgslug={orgslug} items={data.recent} onList={onList} />
      </>}
  </div>
}

function StaffCard({ orgslug, staff }: { orgslug: string; staff: Home['staff'] }) {
  const count = staff.threads.length
  const names = staff.threads.map((row) => row.title).join(' and ')
  return <Link href={getUriWithOrg(orgslug, routePaths.org.admin.threads.staff())} className={cn(card, 'flex items-center gap-4 px-5 py-4 transition-colors hover:bg-foreground/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]')}>
    <span className="min-w-0 flex-1">
      <span className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground">Your staff</span>
      <span className="mt-1 block font-bold">{count} staff thread{count === 1 ? '' : 's'}{staff.new ? ` · ${staff.new} new` : ''}</span>
      <span className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{names}{staff.latest ? `. ${staff.latest}` : ''}</span>
    </span>
    {staff.people.length ? <span className="hidden shrink-0 items-center sm:flex" aria-hidden="true">{staff.people.slice(0, 3).map((person) => <span key={person.id} className="-ml-2 rounded-full ring-2 ring-card first:ml-0"><PersonAvatar user={person as any} size="sm" /></span>)}</span> : null}
  </Link>
}

function Assignments({ orgslug, items }: { orgslug: string; items: HomeAssignment[] }) {
  return <section aria-labelledby="home-assignments" className="flex flex-col gap-3">
    <div className="flex items-baseline justify-between"><h2 id="home-assignments" className={heading}>Your assignments</h2>
      <Link href={getUriWithOrg(orgslug, routePaths.org.admin.assignments())} className="text-sm font-semibold hover:underline">See all</Link></div>
    <ul className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:grid md:grid-cols-2 md:overflow-visible md:px-0 lg:grid-cols-3">
      {items.map((item) => <li key={item.assignment_uuid} className="w-[17rem] shrink-0 snap-start md:w-auto"><AssignmentCard orgslug={orgslug} item={item} /></li>)}
      <li className="w-[17rem] shrink-0 snap-start md:w-auto">
        <Link href={getUriWithOrg(orgslug, routePaths.org.admin.plans())} className="flex h-full min-h-[5.5rem] items-center gap-3 rounded-2xl border border-dashed border-border px-4 py-3 text-sm hover:bg-foreground/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-muted"><Plus size={17} aria-hidden="true" /></span>
          <span><span className="block font-semibold">Assign a plan</span><span className="block text-xs text-muted-foreground">To a group or one learner</span></span>
        </Link>
      </li>
    </ul>
  </section>
}

function AssignmentCard({ orgslug, item }: { orgslug: string; item: HomeAssignment }) {
  const target = homeTarget(item.thread)
  const href = target ? threadHref(orgslug, target) : getUriWithOrg(orgslug, routePaths.org.admin.planAssignment(item.assignment_uuid))
  return <Link href={href} className={cn(card, 'flex h-full flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-foreground/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]')}>
    <span className="flex items-center gap-3">
      <PlanCover plan={item.plan} className="h-9 w-9 shrink-0 rounded-xl" iconSize={17} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-bold">{item.plan.title}</span>
        <span className="block truncate text-xs text-muted-foreground">{assignmentLine(item)}</span>
      </span>
    </span>
    <StatusBar counts={item.counts} unit="steps" label={`${item.plan.title} progress`} />
    <span className="flex items-center gap-2">
      <NeedChips needs={item.needs} className="min-w-0 flex-1" />
      <span className="ml-auto shrink-0 text-xs text-muted-foreground">{item.done}/{item.total} done</span>
    </span>
  </Link>
}

function Recent({ orgslug, items, onList }: { orgslug: string; items: HomeRecent[]; onList?: () => void }) {
  const all = getUriWithOrg(orgslug, routePaths.org.admin.threads.root())
  return <section aria-labelledby="home-recent" className="flex flex-col gap-3">
    <div className="flex items-baseline justify-between"><h2 id="home-recent" className={heading}>Recent threads</h2>
      {onList ? <button type="button" onClick={onList} className="text-sm font-semibold hover:underline">See all</button> : <Link href={all} className="text-sm font-semibold hover:underline md:hidden">See all</Link>}</div>
    {items.length ? <ul className={cn(card, 'flex flex-col divide-y divide-border overflow-hidden')}>
      {items.map((item) => <RecentRow key={item.key} orgslug={orgslug} item={item} />)}
    </ul> : <p className={cn(card, 'px-5 py-6 text-center text-sm text-muted-foreground')}>Threads you write in, open or grade in show up here.</p>}
  </section>
}

function RecentRow({ orgslug, item }: { orgslug: string; item: HomeRecent }) {
  const target = homeTarget(item.target)
  if (!target) return null
  const Icon = item.target.kind === 'group' ? (item.target.plan ? ClipboardList : Users) : item.target.kind === 'staff_room' ? Users : item.target.kind === 'person' && item.target.plan ? ClipboardList : User
  const fresh = item.unread > 0
  return <li>
    <Link href={threadHref(orgslug, target)} className="flex items-start gap-3 px-4 py-3.5 transition-colors hover:bg-foreground/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--org-primary-color)]">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-muted text-foreground"><Icon size={18} aria-hidden="true" /></span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className={cn('truncate', fresh ? 'font-black' : 'font-semibold')}>{item.title}</span>
          {item.at ? <span className="ml-auto shrink-0 text-xs text-muted-foreground">{chatTime(item.at)}</span> : null}
        </span>
        <span className="block truncate text-xs text-muted-foreground">{item.sub}</span>
        {item.preview ? <span className={cn('block truncate text-sm', fresh ? 'text-foreground' : 'text-muted-foreground')}>{item.preview}</span> : null}
      </span>
      {fresh ? <span aria-label={`${item.unread} new`} className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--org-primary-color)]" /> : null}
    </Link>
  </li>
}

function HomeSkeleton() {
  return <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading">
    <Skeleton className="h-24 w-full rounded-2xl" />
    <div className="grid gap-3 md:grid-cols-3">{[0, 1, 2].map((key) => <Skeleton key={key} className="h-28 rounded-2xl" />)}</div>
    <Skeleton className="h-56 w-full rounded-2xl" />
  </div>
}
