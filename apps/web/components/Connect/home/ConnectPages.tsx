'use client'

import React from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { ArrowLeft, ChevronRight, ClipboardList, Info, Lock, MessageSquareText, UserRound } from 'lucide-react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { tr } from '@/lib/tr'
import { Skeleton } from '@components/ui/skeleton'
import { PersonAvatar } from '@components/Goals/share/PersonAvatar'
import { useConnectToken } from '@components/Connect/useConnect'
import ThreadList from '@components/Connect/home/ThreadList'
import { SectionHeader } from '@components/Connect/home/ConnectHome'
import { getUriWithOrg, routePaths } from '@services/config/config'
import { getOrgLogoMediaDirectory } from '@services/media/media'
import { connectHomeApi, connectHomeKeys, type OrgPage as OrgData, type PersonPage as PersonData, type TeamGiven } from '@services/connect/home'
import { teamApi } from '@services/connect/team'

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || '?'

function Back({ orgslug }: { orgslug: string }) {
  return <Link href={getUriWithOrg(orgslug, routePaths.org.connect())} aria-label={tr('connect.threads.back', 'Back to Connect')} className="grid h-10 w-10 place-items-center rounded-xl hover:bg-foreground/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]"><ArrowLeft size={20} /></Link>
}

function Failed({ retry }: { retry: () => void }) {
  return <p className="rounded-2xl border border-border p-6 text-center text-sm text-muted-foreground">{tr('connect.page.didnt_load', 'This page didn’t load.')} <button type="button" className="font-semibold underline" onClick={retry}>{tr('connect.connect_view.try_again', 'Try again')}</button></p>
}

/** The line under an organization's name: the plans it gave you, or for someone on a learner's team, the plans they help on, as listed (FEED-729). */
export function orgPlanLine(helping: boolean, plans: number, listed: number) {
  if (helping) return listed === 1 ? tr('connect.org.helping_one', 'Helping on 1 plan') : tr('connect.org.helping_count', 'Helping on {{count}} plans', { count: listed })
  return plans === 1 ? tr('connect.org.plan_count', '1 plan from them') : tr('connect.org.plans_count', '{{count}} plans from them', { count: plans })
}

/** An organization from the learner's side (CN-13): its details and their threads with it. */
export function ConnectOrgPage({ orgslug, orgUuid }: { orgslug: string; orgUuid: string }) {
  const token = useConnectToken()
  const { data, error, mutate } = useSWR<OrgData>(token ? connectHomeKeys.org(orgUuid) : null, () => connectHomeApi.org(orgUuid, token))
  const plans = data?.threads.filter((row) => row.context.kind === 'plan' || row.context.kind === 'group_plan') || []
  const groups = data?.threads.filter((row) => row.context.kind === 'group') || []
  const inbox = data?.threads.filter((row) => row.context.kind === 'inbox') || []
  const plansTitle = data?.helping ? tr('connect.org.plans_you_help', 'Plans you help on') : tr('connect.org.your_plans', 'Your plans here')
  return <div className="mx-auto w-full max-w-[760px] px-4 pb-24 pt-3 md:px-6 md:pt-8" data-connect-org>
    <Back orgslug={orgslug} />
    {error && !data ? <div className="mt-4"><Failed retry={() => mutate()} /></div> : !data ? <Skeleton className="mt-4 h-96 rounded-3xl" /> : <>
      <header className="mb-7 mt-4 flex items-center gap-4">
        {data.org.logo_image ? <img src={getOrgLogoMediaDirectory(data.org.org_uuid, data.org.logo_image)} alt="" className="h-16 w-16 shrink-0 rounded-2xl object-cover" />
          : <span aria-hidden="true" className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-emerald-50 text-lg font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">{initials(data.org.name)}</span>}
        <span className="min-w-0">
          <h1 className="text-2xl font-black tracking-tight">{data.org.name}</h1>
          <p className="text-sm text-muted-foreground">{orgPlanLine(Boolean(data.helping), data.plans.length, plans.length)}</p>
        </span>
      </header>
      {data.org.description && data.org.description !== data.org.name ? <p className="mb-7 text-sm leading-6 text-muted-foreground">{data.org.description}</p> : null}
      <div className="flex flex-col gap-7">
        {data.org.inbox_uuid ? <Link href={getUriWithOrg(orgslug, routePaths.org.chat(data.org.inbox_uuid))} data-ask-org
          className="flex items-center gap-3 rounded-3xl border border-border bg-card p-4 hover:bg-foreground/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300"><MessageSquareText size={18} aria-hidden="true" /></span>
          <span className="min-w-0 flex-1"><span className="block font-semibold">{tr('connect.org.ask', 'Ask {{org}} a question', { org: data.org.name })}</span><span className="block text-xs text-muted-foreground">{tr('connect.org.ask_line', 'A real person on their staff answers. Your team can’t see it.')}</span></span>
          <ChevronRight size={18} className="text-muted-foreground" aria-hidden="true" />
        </Link> : null}
        <section aria-label={plansTitle}>
          <SectionHeader title={plansTitle} />
          <ThreadList rows={plans} orgslug={orgslug} label={plansTitle} empty={<p className="rounded-3xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">{tr('connect.org.no_plans', 'No plan threads with them yet.')}</p>} />
        </section>
        {groups.length ? <section aria-label={tr('connect.org.groups', 'Groups and announcements')}>
          <SectionHeader title={tr('connect.org.groups', 'Groups and announcements')} />
          <ThreadList rows={groups} orgslug={orgslug} label={tr('connect.org.groups', 'Groups and announcements')} />
        </section> : null}
        {inbox.length ? <section aria-label={tr('connect.org.inbox', 'Your inbox with them')}>
          <SectionHeader title={tr('connect.org.inbox', 'Your inbox with them')} />
          <ThreadList rows={inbox} orgslug={orgslug} label={tr('connect.org.inbox', 'Your inbox with them')} />
        </section> : null}
        {/* Someone on a learner's team has no room with staff in a plan's thread, so the line isn't for them (FEED-729). */}
        {data.helping ? null : <p className="flex items-start gap-2 rounded-2xl bg-muted/70 px-4 py-3 text-[13px] leading-5 text-muted-foreground"><Info size={15} className="mt-0.5 shrink-0" aria-hidden="true" />{tr('connect.org.where_to_ask', 'Questions for a teacher go in the plan’s thread, so the right staff see them.')}</p>}
      </div>
    </>}
  </div>
}

/** Someone the learner shares threads with (CN-14): who they are, their published portfolio, and those threads. No private chat, and nothing about what they can see. */
export function ConnectPersonPage({ orgslug, username }: { orgslug: string; username: string }) {
  const token = useConnectToken()
  const { data, error, mutate } = useSWR<PersonData>(token ? connectHomeKeys.person(username) : null, () => connectHomeApi.person(username, token))
  return <div className="mx-auto w-full max-w-[760px] px-4 pb-24 pt-3 md:px-6 md:pt-8" data-connect-person>
    <Back orgslug={orgslug} />
    {error && !data ? <div className="mt-4"><Failed retry={() => mutate()} /></div> : !data ? <Skeleton className="mt-4 h-96 rounded-3xl" /> : <>
      <header className="mb-7 mt-2 flex flex-col items-center text-center">
        <PersonAvatar user={data.person as any} size="xl" />
        <h1 className="mt-3 text-2xl font-black tracking-tight">{data.person.name}</h1>
        <p className="text-sm text-muted-foreground">@{data.person.username}</p>
      </header>
      <div className="flex flex-col gap-7">
        {data.given ? <Given given={data.given} name={data.person.name} userUuid={String(data.person.user_uuid)} orgslug={orgslug} token={token} /> : null}
        {data.portfolio && !data.given?.portfolio ? <Link href={getUriWithOrg(orgslug, `/user/${encodeURIComponent(data.portfolio.username)}`)} className="flex items-center gap-3 rounded-3xl border border-border bg-card p-4 hover:bg-foreground/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-muted"><UserRound size={18} aria-hidden="true" /></span>
          <span className="min-w-0 flex-1"><span className="block font-semibold">{tr('connect.person.portfolio', '{{name}}’s portfolio', { name: data.person.name.split(' ')[0] })}</span><span className="block text-xs text-muted-foreground">{tr('connect.person.published', 'Published')}</span></span>
          <ChevronRight size={18} className="text-muted-foreground" aria-hidden="true" />
        </Link> : null}
        <section aria-label={tr('connect.person.threads_with', 'Threads with {{name}}', { name: data.person.name })}>
          <SectionHeader title={tr('connect.person.threads_with', 'Threads with {{name}}', { name: data.person.name })} />
          <p className="-mt-1.5 mb-3 text-[13px] text-muted-foreground">{tr('connect.person.threads_line', 'Newest first. Every thread you and {{name}} are both in.', { name: data.person.name.split(' ')[0] })}</p>
          <ThreadList rows={data.threads} orgslug={orgslug} label={tr('connect.person.threads_with', 'Threads with {{name}}', { name: data.person.name })} />
        </section>
      </div>
    </>}
  </div>
}

const rowClass = 'flex items-center gap-3 px-4 py-3 hover:bg-foreground/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--org-primary-color)]'

/** CN-56: a team member opens the learner from their own Connect and sees what they were given. */
function Given({ given, name, userUuid, orgslug, token }: { given: TeamGiven; name: string; userUuid: string; orgslug: string; token?: string }) {
  const router = useRouter()
  const first = name.split(' ')[0]
  const message = async () => {
    try {
      const found = await teamApi.withMember(userUuid, token)
      router.push(`${getUriWithOrg(orgslug, routePaths.org.chat(found.conversation_uuid))}?topic=${encodeURIComponent(found.topic_uuid)}`)
    } catch (messageError: any) {
      toast.error(messageError?.message || tr('connect.chat_pane.that_didn_t_work', 'That didn’t work'))
    }
  }
  const nothing = !given.portfolio && !given.plans.length
  return <section aria-label={tr('connect.person.shared_with_you', 'What {{name}} shares with you', { name: first })} data-team-given>
    <SectionHeader title={tr('connect.person.shared_with_you', 'What {{name}} shares with you', { name: first })} />
    {nothing ? <p className="rounded-3xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">{tr('connect.person.nothing_shared', '{{name}} hasn’t shared anything with you yet.', { name: first })}</p>
      : <ul className="divide-y divide-border overflow-hidden rounded-3xl border border-border bg-card">
        {given.portfolio ? <li><Link href={getUriWithOrg(orgslug, `/user/${encodeURIComponent(given.portfolio.username)}`)} className={rowClass}>
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-muted"><UserRound size={18} aria-hidden="true" /></span>
          <span className="min-w-0 flex-1"><span className="block font-semibold">{tr('connect.person.portfolio', '{{name}}’s portfolio', { name: first })}</span>
            <span className="block text-xs text-muted-foreground">{given.portfolio.can_comment ? tr('connect.person.private_comment', 'Private portfolio · you can comment on its sections') : tr('connect.person.private_see', 'Private portfolio · you can see it')}</span></span>
          <ChevronRight size={18} className="text-muted-foreground" aria-hidden="true" />
        </Link></li> : null}
        {given.plans.map((plan) => <li key={plan.goal_uuid}><Link href={getUriWithOrg(orgslug, routePaths.org.plan(plan.goal_uuid))} className={rowClass}>
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300"><ClipboardList size={18} aria-hidden="true" /></span>
          <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{plan.title}</span>
            <span className="block text-xs text-muted-foreground">{plan.level === 'comment' ? tr('connect.person.plan_comment', 'Plan · you can comment') : tr('connect.person.plan_view', 'Plan · you can see it')}</span></span>
          <ChevronRight size={18} className="text-muted-foreground" aria-hidden="true" />
        </Link></li>)}
      </ul>}
    <button type="button" onClick={message} className="mt-3 inline-flex h-11 items-center gap-2 rounded-full border border-border bg-background px-4 text-sm font-semibold hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]">
      <MessageSquareText size={16} aria-hidden="true" />{tr('connect.person.message', 'Message {{name}}', { name: first })}
    </button>
    <p className="mt-3 flex items-start gap-2 text-[13px] leading-5 text-muted-foreground"><Lock size={14} className="mt-[3px] shrink-0" aria-hidden="true" />{tr('connect.person.they_choose', '{{name}} chooses what you see, and can change it any time.', { name: first })}</p>
  </section>
}
