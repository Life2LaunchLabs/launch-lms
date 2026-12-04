'use client'

import React from 'react'
import useSWR, { mutate } from 'swr'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { Button } from '@components/ui/button'
import useGoalInvitations, { type OrgGoalInvitation } from '@components/Hooks/useGoalInvitations'
import { isGoalsKey } from '@services/goals/goals'
import { goalSharingApi, invitationPreviewKey, myInvitationsKey, orgInvitationPreviewKey, type ReceivedInvitation } from '@services/goals/sharing'
import SharedPlanPreview from './SharedPlanPreview'
import { swrFetcher } from '@services/utils/ts/requests'
import { getUriWithOrg, routePaths } from '@services/config/config'

import { tr } from '@/lib/tr'
/**
 * Invitations to work on someone's goal, and goals an organization handed the learner, answered here. `compact`
 * puts each on one line, as the phase page shows them (PH-18).
 */
export default function Invitations({ token, orgslug, compact = false }: { token?: string; orgslug: string; compact?: boolean }) {
  const router = useRouter()
  const { data: invitations = [] } = useSWR<ReceivedInvitation[]>(token ? myInvitationsKey() : null, (url: string) => swrFetcher(url, token), { revalidateOnFocus: true })
  const [busy, setBusy] = React.useState('')
  const { invitations: orgGoals, respond: respondOrg } = useGoalInvitations()
  // The plan being read before an answer (PN-07): an invitation to be its learner, or a goal an organization handed them.
  const [reading, setReading] = React.useState<{ kind: 'invite'; invite: ReceivedInvitation } | { kind: 'org'; goal: OrgGoalInvitation } | null>(null)
  if (!invitations.length && !orgGoals.length) return null
  // Saying yes opens the plan (FEED-141).
  const answer = async (uuid: string, send: () => Promise<unknown>, open?: string) => {
    setBusy(uuid)
    try { await send(); await mutate(isGoalsKey); if (open) router.push(getUriWithOrg(orgslug, routePaths.org.plan(open))) } catch { toast.error(tr('goals.invitations.could_not_respond_to_this', 'Could not respond to this invitation')) } finally { setBusy('') }
  }
  const respond = (invite: ReceivedInvitation, accept: boolean) => answer(invite.invitation_uuid, () => goalSharingApi.respondInvitation(invite.invitation_uuid, accept, token), accept ? invite.goal.goal_uuid : undefined)
  const respondGoal = (goal: OrgGoalInvitation, accept: boolean) => answer(goal.goal_uuid, () => respondOrg(goal, accept), accept ? goal.goal_uuid : undefined)
  const row = compact ? 'flex items-center gap-2 rounded-2xl border border-border bg-card py-2 pl-3.5 pr-2' : 'flex flex-wrap items-center gap-3 rounded-2xl border-2 border-border bg-card p-4'
  const Line = ({ title, from }: { title: string; from: string }) => compact
    ? <p className="truncate text-sm"><b className="font-bold">{title}</b><span className="text-muted-foreground"> · {from}</span></p>
    : <><p className="font-bold">{title}</p><p className="text-sm text-muted-foreground">{from}</p></>
  return <section aria-label={tr('goals.invitations.goal_invitations', 'Goal invitations')} className="flex flex-col gap-3">
    {compact ? null : <h2 className="text-xl font-extrabold tracking-tight">{tr('goals.invitations.invitations', 'Invitations')}</h2>}
    {orgGoals.map((goal) => <div key={goal.goal_uuid} className={row}>
      <div className="min-w-0 flex-1">
        <Line title={goal.title} from={goal.organization?.name || tr('goals.invitations.launch_lms', 'Life2Launch')} />
      </div>
      <Button size="sm" variant="ghost" disabled={busy === goal.goal_uuid} onClick={() => void respondGoal(goal, false)}>{tr('goals.invitations.decline', 'Decline')}</Button>
      <Button size="sm" variant="brand" disabled={busy === goal.goal_uuid} onClick={() => setReading({ kind: 'org', goal })}>{tr('goals.invitations.read_it', 'Read it')}</Button>
    </div>)}
    {invitations.map((invite) => <div key={invite.invitation_uuid} className={row}>
      <div className="min-w-0 flex-1">
        <Line title={invite.goal.title} from={`${invite.organization?.name || invite.invited_by?.name || invite.invited_by?.username || tr('goals.invitations.launch_lms', 'Life2Launch')}${invite.kind !== 'subject' ? tr('goals.invitations.help_as_name', ' · Help as {{name}}', { name: invite.role.name }) : ''}`} />
        {!compact && invite.kind !== 'subject' && invite.role.means ? <p className="text-sm text-muted-foreground">{tr('goals.invitations.role_means', 'As {{name}}, {{means}}.', { name: invite.role.name, means: invite.role.means })}</p> : null}
      </div>
      <Button size="sm" variant="ghost" disabled={busy === invite.invitation_uuid} onClick={() => void respond(invite, false)}>{tr('goals.invitations.decline', 'Decline')}</Button>
      {invite.kind === 'subject'
        ? <Button size="sm" variant="brand" disabled={busy === invite.invitation_uuid} onClick={() => setReading({ kind: 'invite', invite })}>{tr('goals.invitations.read_it', 'Read it')}</Button>
        : <Button size="sm" variant="brand" disabled={busy === invite.invitation_uuid} onClick={() => void respond(invite, true)}>{tr('goals.invitations.accept', 'Accept')}</Button>}
    </div>)}
    <SharedPlanPreview token={token} open={!!reading} onOpenChange={(open) => { if (!open) setReading(null) }}
      previewKey={reading?.kind === 'invite' ? invitationPreviewKey(reading.invite.invitation_uuid) : reading?.kind === 'org' ? orgInvitationPreviewKey(reading.goal.goal_uuid) : null}
      busy={!!busy} onAccept={() => {
        const current = reading
        setReading(null)
        if (current?.kind === 'invite') void respond(current.invite, true)
        else if (current?.kind === 'org') void respondGoal(current.goal, true)
      }} />
  </section>
}
