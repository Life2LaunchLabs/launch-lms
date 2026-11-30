'use client'

import React from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { ChevronRight, MessagesSquare } from 'lucide-react'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { Skeleton } from '@components/ui/skeleton'
import { PersonAvatar } from '@components/Goals/share/PersonAvatar'
import { useConnectToken } from '@components/Connect/useConnect'
import OpportunitiesTeaser from '@components/Connect/home/OpportunitiesTeaser'
import ThreadList from '@components/Connect/home/ThreadList'
import { getUriWithOrg, routePaths } from '@services/config/config'
import { getOrgLogoMediaDirectory } from '@services/media/media'
import { connectHomeApi, connectHomeKeys, type ConnectHome as HomeData, type HomeOrg } from '@services/connect/home'
import type { PersonSummary } from '@services/goals/types'

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || '?'

function names(people: PersonSummary[]): string {
  const list = people.map((person) => person.name)
  if (list.length <= 2) return list.join(tr('connect.home.and', ' and '))
  return `${list.slice(0, -1).join(', ')}${tr('connect.home.and', ' and ')}${list[list.length - 1]}`
}

export function SectionHeader({ title, href, more }: { title: string; href?: string; more?: string }) {
  return <div className="mb-3 flex items-baseline justify-between gap-3">
    <h2 className="text-[17px] font-bold tracking-tight">{title}</h2>
    {href ? <Link href={href} className="rounded-md text-[13px] font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]">{more || tr('connect.home.see_all', 'See all')}</Link> : null}
  </div>
}

/** Your team: who's helping the learner, leading the home (CN-10). */
function TeamCard({ team, href }: { team: PersonSummary[]; href: string }) {
  const count = team.length
  return <Link href={href} className="flex items-center gap-4 rounded-3xl border border-border bg-card p-5 hover:bg-foreground/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]">
    <span className="min-w-0 flex-1">
      <span className="block text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">{tr('connect.home.your_team', 'Your team')}</span>
      <span className="mt-1 block text-lg font-bold">{count ? count === 1 ? tr('connect.home.person_helping', '1 person helping you') : tr('connect.home.people_helping', '{{count}} people helping you', { count }) : tr('connect.home.no_team', 'Bring in the people who help you')}</span>
      <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">{count ? names(team) : tr('connect.home.no_team_line', 'A parent, a coach or a mentor. You choose what each of them sees.')}</span>
    </span>
    {count ? <span className="flex shrink-0 -space-x-2.5" aria-hidden="true">{team.slice(0, 3).map((person) => <span key={person.id} className="rounded-full ring-2 ring-card"><PersonAvatar user={person as any} size="md" /></span>)}</span>
      : <ChevronRight size={18} className="shrink-0 text-muted-foreground" aria-hidden="true" />}
  </Link>
}

function OrgTile({ org, href }: { org: HomeOrg; href: string }) {
  return <Link href={href} aria-label={`${org.name}${org.unread ? `, ${tr('connect.home.new', 'new messages')}` : ''}`}
    className="flex min-w-[230px] items-center gap-3 rounded-2xl border border-border bg-card px-3 py-3 hover:bg-foreground/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)] sm:min-w-0">
    {org.logo_image ? <img src={getOrgLogoMediaDirectory(org.org_uuid, org.logo_image)} alt="" className="h-10 w-10 shrink-0 rounded-xl object-cover" />
      : <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-[13px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">{initials(org.name)}</span>}
    <span className="min-w-0 flex-1">
      <span className="block truncate text-sm font-semibold">{org.name}</span>
      {org.line ? <span className="block truncate text-xs text-muted-foreground">{org.line}</span> : null}
    </span>
    {org.unread ? <span className="h-2 w-2 shrink-0 rounded-full bg-blue-600 dark:bg-blue-400" aria-hidden="true" /> : null}
  </Link>
}

function HomeSkeleton() {
  return <div className="flex flex-col gap-8" aria-busy="true">
    <Skeleton className="h-28 rounded-3xl" />
    <div className="grid gap-2.5 sm:grid-cols-3">{[0, 1, 2].map((item) => <Skeleton key={item} className="h-16 rounded-2xl" />)}</div>
    <Skeleton className="h-72 rounded-3xl" />
  </div>
}

/**
 * The learner's Connect home (CN-10): their team, then their organizations, then their recent threads
 * (the inbox, CN-12), then Opportunities near you (CN-15).
 */
export default function ConnectHome({ orgslug, settings }: { orgslug: string; settings?: React.ReactNode }) {
  const token = useConnectToken()
  const { data, error, mutate } = useSWR<HomeData>(token ? connectHomeKeys.home() : null, () => connectHomeApi.home(token), { refreshInterval: 30_000, revalidateOnFocus: true })
  const href = (path: string) => getUriWithOrg(orgslug, path)
  return <div className="mx-auto w-full max-w-[760px] px-4 pb-24 pt-4 md:px-6 md:pt-10" data-connect-home>
    <header className="mb-6 flex items-center justify-between gap-3">
      <h1 className="text-[28px] font-black tracking-tight md:text-[32px]">{tr('connect.connect_view.connect', 'Connect')}</h1>
      <span className="flex items-center gap-1">
      <Link href={href(routePaths.org.threads())} aria-label={tr('connect.home.all_threads', 'All threads')} className="grid h-10 w-10 place-items-center rounded-xl text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]">
        <MessagesSquare size={20} />
      </Link>
      {settings}
      </span>
    </header>
    {error && !data ? <p className="rounded-2xl border border-border p-6 text-center text-sm text-muted-foreground">{tr('connect.home.didnt_load', 'Connect didn’t load.')} <button type="button" className="font-semibold underline" onClick={() => mutate()}>{tr('connect.connect_view.try_again', 'Try again')}</button></p>
      : !data ? <HomeSkeleton />
      : <div className="flex flex-col gap-8">
        <TeamCard team={data.team} href={href(routePaths.org.portfolio() + '/people')} />
        {data.organizations.length ? <section aria-label={tr('connect.home.your_organizations', 'Your organizations')}>
          <SectionHeader title={tr('connect.home.your_organizations', 'Your organizations')} />
          <div className={cn('-mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0')}>
            {data.organizations.map((org) => <OrgTile key={org.org_uuid} org={org} href={href(routePaths.org.connectOrg(org.org_uuid))} />)}
          </div>
        </section> : null}
        <section aria-label={tr('connect.home.recent_threads', 'Recent threads')}>
          <SectionHeader title={tr('connect.home.recent_threads', 'Recent threads')} href={href(routePaths.org.threads())} />
          <ThreadList rows={data.recent} orgslug={orgslug} label={tr('connect.home.recent_threads', 'Recent threads')}
            empty={<p className="rounded-3xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">{tr('connect.home.no_recent', 'When you or the people helping you write about a plan, the thread shows up here.')}</p>} />
        </section>
        <OpportunitiesTeaser />
      </div>}
  </div>
}
