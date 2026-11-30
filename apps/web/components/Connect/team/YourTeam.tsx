'use client'

import React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import useSWR from 'swr'
import toast from 'react-hot-toast'
import { ArrowLeft, ClipboardList, Lock, MessagesSquare, Search, SlidersHorizontal, UserPlus, X } from 'lucide-react'
import { tr } from '@/lib/tr'
import { Button } from '@components/ui/button'
import { Input } from '@components/ui/input'
import { Label } from '@components/ui/label'
import { Skeleton } from '@components/ui/skeleton'
import { Switch } from '@components/ui/switch'
import { useAsk } from '@components/ui/ask-dialog'
import EditSheet from '@components/Goals/edit/EditSheet'
import { PersonAvatar } from '@components/Goals/share/PersonAvatar'
import { useConnectToken } from '@components/Connect/useConnect'
import { getUriWithOrg, routePaths } from '@services/config/config'
import { teamApi, teamKeys, type MemberAccess, type PlanLevel, type TeamMember, type YourTeam } from '@services/connect/team'

function Header({ title, href }: { title: string; href: string }) {
  return <header className="mb-4 flex items-center gap-2">
    <Link href={href} aria-label={tr('connect.threads.back', 'Back')} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl hover:bg-foreground/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]"><ArrowLeft size={20} /></Link>
    <h1 className="min-w-0 truncate text-xl font-black tracking-tight">{title}</h1>
  </header>
}

function Failed({ retry }: { retry: () => void }) {
  return <p className="rounded-2xl border border-border p-6 text-center text-sm text-muted-foreground">{tr('connect.page.didnt_load', 'This page didn’t load.')} <button type="button" className="font-semibold underline" onClick={retry}>{tr('connect.connect_view.try_again', 'Try again')}</button></p>
}

function invitedOn(iso: string | null) {
  if (!iso) return ''
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : tr('connect.team.invited_on', 'Invited {{date}}', { date: date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) })
}

/** Your team (TH-3, CN-50, CN-51): the people the learner invited, what each sees, and who hasn't accepted yet. */
export function YourTeamPage({ orgslug }: { orgslug: string }) {
  const token = useConnectToken()
  const { data, error, mutate } = useSWR<YourTeam>(token ? teamKeys.team() : null, () => teamApi.team(token))
  const [inviting, setInviting] = React.useState(false)
  const href = (path: string) => getUriWithOrg(orgslug, path)
  const resend = async (member: TeamMember) => {
    try {
      await mutate(await teamApi.resend(String(member.user.user_uuid), token), { revalidate: false })
      toast.success(tr('connect.team.resent', 'Invitation sent again'))
    } catch (resendError: any) {
      toast.error(resendError?.message || tr('connect.chat_pane.that_didn_t_work', 'That didn’t work'))
    }
  }
  return <div className="mx-auto w-full max-w-[640px] px-4 pb-24 pt-3 md:px-6 md:pt-8" data-your-team>
    <Header title={tr('connect.home.your_team', 'Your team')} href={href(routePaths.org.connect())} />
    {error && !data ? <Failed retry={() => mutate()} /> : !data ? <div className="flex flex-col gap-4"><Skeleton className="h-12 rounded-full" /><Skeleton className="h-48 rounded-3xl" /></div> : <div className="flex flex-col gap-5">
      <p className="text-[15px] leading-6 text-muted-foreground">{tr('connect.team.intro', 'People you invite to help you. You choose what each of them can see and comment on.')}</p>
      <Button type="button" className="h-12 w-full rounded-2xl text-[15px] font-bold" onClick={() => setInviting(true)}><UserPlus size={18} aria-hidden="true" />{tr('connect.team.invite', 'Invite someone')}</Button>
      {data.members.length ? <ul className="divide-y divide-border overflow-hidden rounded-3xl border border-border bg-card" aria-label={tr('connect.home.your_team', 'Your team')}>
        {data.members.map((member) => <li key={member.user.user_uuid}>
          <Link href={href(routePaths.org.teamMember(String(member.user.user_uuid)))} aria-label={tr('connect.team.what_sees', 'What {{name}} can see', { name: member.user.name })}
            className="flex items-center gap-3 px-4 py-3.5 hover:bg-foreground/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--org-primary-color)]">
            <PersonAvatar user={member.user as any} size="md" />
            <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{member.user.name}</span>
              <span className="block truncate text-[13px] text-muted-foreground">{[member.label, member.sees].filter(Boolean).join(' · ')}</span></span>
            <SlidersHorizontal size={18} className="shrink-0 text-muted-foreground" aria-hidden="true" />
          </Link>
        </li>)}
      </ul> : <p className="rounded-3xl border border-dashed border-border px-4 py-8 text-center text-sm leading-6 text-muted-foreground">{tr('connect.team.no_members', 'A parent, a coach or a mentor. They join once they accept, and see only what you choose.')}</p>}
      {data.thread_uuid && data.members.length ? <Link href={href(routePaths.org.chat(data.thread_uuid))} className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 font-semibold hover:bg-foreground/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]">
        <MessagesSquare size={18} aria-hidden="true" />{tr('connect.team.open_thread', 'Open your team thread')}
      </Link> : null}
      {data.waiting.length ? <section aria-label={tr('connect.team.waiting', 'Waiting to accept')}>
        <h2 className="mb-2.5 text-[17px] font-bold">{tr('connect.team.waiting', 'Waiting to accept')}</h2>
        <ul className="divide-y divide-border overflow-hidden rounded-3xl border border-border bg-card">
          {data.waiting.map((member) => <li key={member.user.user_uuid} className="flex items-center gap-3 px-4 py-3.5">
            <PersonAvatar user={member.user as any} size="md" />
            <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{member.user.name}</span><span className="block truncate text-[13px] text-muted-foreground">{invitedOn(member.invited)}</span></span>
            <Button type="button" variant="outline" size="sm" className="rounded-full font-bold" onClick={() => resend(member)}>{tr('connect.team.resend', 'Resend')}</Button>
          </li>)}
        </ul>
      </section> : null}
      <p className="flex items-start gap-2 rounded-2xl bg-muted/70 px-4 py-3 text-[13px] leading-5 text-muted-foreground"><Lock size={15} className="mt-0.5 shrink-0" aria-hidden="true" />{data.notice}</p>
    </div>}
    <InviteSheet open={inviting} onOpenChange={setInviting} token={token} onInvited={(team) => { setInviting(false); void mutate(team, { revalidate: false }) }} />
  </div>
}

function InviteSheet({ open, onOpenChange, token, onInvited }: {
  open: boolean
  onOpenChange: (open: boolean) => void // eslint-disable-line no-unused-vars
  token?: string
  onInvited: (team: YourTeam) => void // eslint-disable-line no-unused-vars
}) {
  const [handle, setHandle] = React.useState('')
  const [saving, setSaving] = React.useState(false)
  const [problem, setProblem] = React.useState('')
  React.useEffect(() => { if (open) { setHandle(''); setProblem('') } }, [open])
  const send = async () => {
    if (!handle.trim() || saving) return
    setSaving(true)
    setProblem('')
    try {
      onInvited(await teamApi.invite(handle.trim(), token))
      toast.success(tr('connect.team.invited', 'Invitation sent. They join once they accept.'))
    } catch (inviteError: any) {
      setProblem(inviteError?.message || tr('connect.chat_pane.that_didn_t_work', 'That didn’t work'))
    } finally {
      setSaving(false)
    }
  }
  return <EditSheet open={open} onOpenChange={onOpenChange} color="" title={tr('connect.team.invite', 'Invite someone')}
    description={tr('connect.team.invite_line', 'They join once they accept. They see nothing until you choose what to share.')}
    footer={<Button type="button" className="h-12 w-full rounded-full text-[15px] font-bold" disabled={!handle.trim() || saving} onClick={send}>{tr('connect.team.send_invite', 'Send invitation')}</Button>}>
    <form className="flex flex-col gap-1.5" onSubmit={(event) => { event.preventDefault(); send() }}>
      <Label htmlFor="team-invite-handle">{tr('connect.team.email_or_username', 'Email or username')}</Label>
      <Input id="team-invite-handle" value={handle} autoComplete="off" onChange={(event) => setHandle(event.target.value)} placeholder="mom@example.com or @username" aria-invalid={Boolean(problem)} aria-describedby={problem ? 'team-invite-problem' : undefined} />
      {problem ? <p id="team-invite-problem" role="alert" className="text-sm text-red-600 dark:text-red-400">{problem}</p> : null}
    </form>
  </EditSheet>
}

/** What one member can see (CN-53): the private portfolio and each plan, changed at once (CN-54); and removing them (CN-55). */
export function MemberAccessPage({ orgslug, userUuid }: { orgslug: string; userUuid: string }) {
  const token = useConnectToken()
  const router = useRouter()
  const { confirm, dialog } = useAsk()
  const { data, error, mutate } = useSWR<MemberAccess>(token ? teamKeys.access(userUuid) : null, () => teamApi.access(userUuid, token))
  const [query, setQuery] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const first = data?.user.name.split(' ')[0] || ''
  const teamHref = getUriWithOrg(orgslug, routePaths.org.team())
  const change = async (run: () => Promise<MemberAccess>) => {
    if (busy) return
    setBusy(true)
    try {
      await mutate(await run(), { revalidate: false })
    } catch (changeError: any) {
      toast.error(changeError?.message || tr('connect.chat_pane.that_didn_t_work', 'That didn’t work'))
    } finally {
      setBusy(false)
    }
  }
  const setPortfolio = (see: boolean, comment: boolean) => change(() => teamApi.setPortfolio(userUuid, see, see && comment, token))
  const setPlan = (goalUuid: string, level: PlanLevel) => change(() => teamApi.setPlan(userUuid, goalUuid, level, token))
  const remove = async () => {
    if (!data) return
    const sure = await confirm({ title: tr('connect.team.remove_title', 'Remove {{name}} from your team?', { name: data.user.name }),
      body: tr('connect.team.remove_line', 'They stop seeing your portfolio and plans right away, and leave every topic. What they already wrote stays.'),
      action: tr('connect.team.remove', 'Remove'), danger: true })
    if (!sure) return
    try {
      await teamApi.remove(userUuid, token)
      toast.success(tr('connect.team.removed', '{{name}} is off your team', { name: data.user.name }))
      router.push(teamHref)
    } catch (removeError: any) {
      toast.error(removeError?.message || tr('connect.chat_pane.that_didn_t_work', 'That didn’t work'))
    }
  }
  const shared = data?.plans.filter((plan) => plan.level !== 'off') || []
  const needle = query.trim().toLowerCase()
  const found = needle ? (data?.plans || []).filter((plan) => plan.level === 'off' && `${plan.title} ${plan.line}`.toLowerCase().includes(needle)).slice(0, 8) : []
  return <div className="mx-auto w-full max-w-[640px] px-4 pb-24 pt-3 md:px-6 md:pt-8" data-team-access>
    <Header title={data ? tr('connect.team.what_sees', 'What {{name}} can see', { name: first }) : tr('connect.home.your_team', 'Your team')} href={teamHref} />
    {error && !data ? <Failed retry={() => mutate()} /> : !data ? <div className="flex flex-col gap-4"><Skeleton className="h-32 rounded-3xl" /><Skeleton className="h-48 rounded-3xl" /></div> : <div className="flex flex-col gap-6">
      <p className="text-[15px] leading-6 text-muted-foreground">{tr('connect.team.access_intro', 'Changes apply right away. Your public portfolio is open to anyone with the link, so it isn’t listed here.')}</p>
      <section aria-labelledby="access-portfolio">
        <h2 id="access-portfolio" className="mb-2.5 text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">{tr('connect.team.private_portfolio', 'Private portfolio')}</h2>
        <div className="divide-y divide-border rounded-3xl border border-border bg-card">
          <label className="flex cursor-pointer items-center gap-4 px-4 py-3.5">
            <span className="min-w-0 flex-1"><span className="block font-semibold">{tr('connect.team.see_it', 'See it')}</span><span className="block text-[13px] text-muted-foreground">{tr('connect.team.see_it_line', 'Drafts and work you haven’t published')}</span></span>
            <Switch checked={data.portfolio.see} disabled={busy} onCheckedChange={(on) => setPortfolio(on, data.portfolio.comment)} aria-label={tr('connect.team.see_portfolio', 'See your private portfolio')} />
          </label>
          <label className="flex cursor-pointer items-center gap-4 px-4 py-3.5">
            <span className="min-w-0 flex-1"><span className="block font-semibold">{tr('connect.team.comment', 'Comment')}</span><span className="block text-[13px] text-muted-foreground">{tr('connect.team.comment_line', '{{name}} can start threads on your portfolio and its sections', { name: first })}</span></span>
            <Switch checked={data.portfolio.comment} disabled={busy || !data.portfolio.see} onCheckedChange={(on) => setPortfolio(true, on)} aria-label={tr('connect.team.comment_portfolio', 'Comment on your portfolio')} />
          </label>
        </div>
      </section>
      <section aria-labelledby="access-plans">
        <h2 id="access-plans" className="mb-2.5 text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">{tr('connect.team.plans', 'Plans')}</h2>
        <div className="relative">
          <Search size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={tr('connect.team.search_plans', 'Search your plans to share one')} aria-label={tr('connect.team.search_plans', 'Search your plans to share one')} className="h-12 rounded-2xl pl-11" />
        </div>
        {needle ? <ul className="mt-2 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card" aria-label={tr('connect.team.matching_plans', 'Plans to share')}>
          {found.map((plan) => <li key={plan.goal_uuid}><button type="button" disabled={busy} onClick={() => { setQuery(''); void setPlan(plan.goal_uuid, 'view') }} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-foreground/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--org-primary-color)]">
            <ClipboardList size={18} className="shrink-0 text-blue-700 dark:text-blue-300" aria-hidden="true" />
            <span className="min-w-0 flex-1"><span className="block truncate font-medium">{plan.title}</span><span className="block truncate text-xs text-muted-foreground">{plan.line}</span></span>
            <span className="text-sm font-semibold text-blue-600 dark:text-blue-400">{tr('connect.team.share', 'Share')}</span>
          </button></li>)}
          {!found.length ? <li className="px-4 py-3 text-sm text-muted-foreground">{tr('connect.team.no_match', 'No other plan matches.')}</li> : null}
        </ul> : null}
        <p className="mb-2 mt-3 text-[13px] text-muted-foreground">{tr('connect.team.shared_count', 'Shared with {{name}} ({{count}} of {{total}} plans)', { name: first, count: shared.length, total: data.plans.length })}</p>
        {shared.length ? <ul className="divide-y divide-border rounded-3xl border border-border bg-card" aria-label={tr('connect.team.shared_with', 'Shared with {{name}}', { name: first })}>
          {shared.map((plan) => <li key={plan.goal_uuid} className="px-4 py-3.5">
            <div className="flex items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300"><ClipboardList size={17} aria-hidden="true" /></span>
              <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{plan.title}</span><span className="block truncate text-[13px] text-muted-foreground">{plan.line}</span></span>
              <button type="button" disabled={busy} onClick={() => setPlan(plan.goal_uuid, 'off')} aria-label={tr('connect.team.stop_sharing', 'Stop sharing {{plan}}', { plan: plan.title })} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]"><X size={18} /></button>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-x-6 gap-y-2 pl-12">
              <label className="flex items-center gap-2 text-sm font-medium"><Switch checked disabled={busy} onCheckedChange={(on) => setPlan(plan.goal_uuid, on ? plan.level : 'off')} aria-label={tr('connect.team.see_plan', 'See {{plan}}', { plan: plan.title })} />{tr('connect.team.see', 'See')}</label>
              <label className="flex items-center gap-2 text-sm font-medium"><Switch checked={plan.level === 'comment'} disabled={busy} onCheckedChange={(on) => setPlan(plan.goal_uuid, on ? 'comment' : 'view')} aria-label={tr('connect.team.comment_plan', 'Comment on {{plan}}', { plan: plan.title })} />{tr('connect.team.comment', 'Comment')}</label>
            </div>
          </li>)}
        </ul> : <p className="rounded-3xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">{tr('connect.team.no_plans_shared', 'No plans shared yet. Search above to share one.')}</p>}
      </section>
      {dialog}
      <button type="button" onClick={remove} className="self-center rounded-md px-3 py-2 text-[15px] font-semibold text-red-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 dark:text-red-400">{tr('connect.team.remove_from', 'Remove {{name}} from your team', { name: first })}</button>
    </div>}
  </div>
}
