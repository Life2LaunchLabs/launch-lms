'use client'

import React from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { Award, BookOpen, Map, MoreHorizontal, Settings2, UserPlus, X } from 'lucide-react'
import { CoachFace } from '@components/Hub/library/CoachFace'
import toast from 'react-hot-toast'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from '@components/ui/dropdown-menu'
import { useGoalEditing } from '@components/Goals/edit/GoalEditing'
import { useLHSession } from '@components/Contexts/LHSessionContext'
import GoalShareDialog from '@components/Goals/share/GoalShareDialog'
import { GoalChatChip } from '@components/Goals/chat/GoalChat'
import { getUriWithOrg, routePaths } from '@services/config/config'
import { goalUrl, isGoalsKey } from '@services/goals/goals'
import { goalLifecycleApi } from '@services/goals/lifecycle'
import { lifeApi, lifeUrl } from '@services/life/life'
import { phaseOfGoal } from './phases'
import { can, type Goal, type PersonSummary } from '@services/goals/types'
import { getUserAvatarMediaDirectory } from '@services/media/media'
import { swrFetcher } from '@services/utils/ts/requests'
import type { GoalBadge } from './GoalHeader'

import { tr } from '@/lib/tr'
import { cn } from '@/lib/utils'
const deepChip = 'flex min-h-10 items-center gap-2 rounded-xl bg-black/15 px-3 text-xs font-bold text-[var(--plan-deep-ink)] transition hover:bg-black/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--plan-deep-ink)]'
// Under the plan header (DEV-323) the actions sit on the page, as quiet chips.
const pageChip = 'flex min-h-9 items-center gap-2 rounded-full border border-border bg-card px-3 text-xs font-bold text-foreground transition hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2'

type Person = { collaborator_uuid: string | null; user: PersonSummary | null; is_subject: boolean }

function Avatar({ user }: { user: PersonSummary | null }) {
  const src = user?.avatar_image ? (String(user.avatar_image).startsWith('http') ? user.avatar_image : getUserAvatarMediaDirectory(user.user_uuid || '', user.avatar_image)) : ''
  return src ? <img src={src} alt="" className="h-5 w-5 shrink-0 rounded-full object-cover" />
    : <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-foreground text-[8px] font-black text-background">{String(user?.name || '?').split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase()}</span>
}

/** Who a goal is shared with, its settings, and the goal's other actions, sitting on its header card. */
export default function GoalHeaderActions({ orgslug, goal, badge, token, onBack, coachWorking = false, onEndCoach, onPlanWithCoach, onPage = false }: {
  orgslug: string; goal: Goal; badge?: GoalBadge; token?: string; onBack: () => void
  /** On the page under the plan header, not on the goal's deep-colored header card. */
  onPage?: boolean
  /** Coach has a session running on this goal. */
  coachWorking?: boolean
  onEndCoach?: () => void
  onPlanWithCoach?: () => void
}) {
  const { mutate } = useSWRConfig()
  const chip = onPage ? pageChip : deepChip
  // The goal's settings (name, why, icon, colour, dates) open in a sheet, for whoever can change them.
  const editing = useGoalEditing()
  const onSettings = editing && (can(goal, 'edit_plan_details') || can(goal, 'edit_schedule')) ? () => editing.open({ kind: 'settings' }) : undefined
  const [shareOpen, setShareOpen] = React.useState(false)
  const { data: people } = useSWR<{ collaborators: Person[] }>(token ? goalUrl(goal.goal_uuid, '/people') : null, (url: string) => swrFetcher(url, token))
  const session = useLHSession() as any
  const viewerId = String(session?.data?.user?.id ?? '')
  const everyone = people?.collaborators || []
  // The learner hears who they shared with. Anyone else (staff, a parent on the team) gets the same count as the list
  // the button opens, which includes the learner and them (DEV-337).
  const viewerIsSubject = everyone.some((person) => person.is_subject && String(person.user?.id ?? '') === viewerId)
  const others = everyone.filter((person) => viewerIsSubject || !everyone.length ? !person.is_subject : String(person.user?.id ?? '') !== viewerId)
  const label = viewerIsSubject || !everyone.length
    ? others.length === 1 ? `Shared with ${others[0].user?.name || '1 person'}` : others.length ? `Shared with ${others.length} people` : can(goal, 'manage_collaborators') || can(goal, 'request_collaborators') ? tr('lit.quest_bar.share', 'Share') : tr('lit.goal_header_actions.people_with_access', 'People with access')
    : tr('goals.goal_header_actions.count_people_with_access', '{{count}} people with access', { count: everyone.length })
  const personal = goal.ownership === 'personal'
  const finished = goal.status === 'finished' || goal.status === 'archived'
  React.useEffect(() => setShareOpen(false), [goal.goal_uuid])
  const refresh = () => mutate((key) => isGoalsKey(key))

  // Finishing is the goal's last step; the menu only reopens a finished goal.
  const reopen = async () => {
    try { await goalLifecycleApi.reopen(goal.goal_uuid, token); await refresh() } catch (error: any) { toast.error(error?.message || tr('goals.goal_header_actions.could_not_reopen_this_goal', 'Could not reopen this goal')) }
  }
  const remove = async () => {
    if (!window.confirm(`Delete “${goal.title}” and its progress?`)) return
    try { await goalLifecycleApi.remove(goal.goal_uuid, token); onBack(); await refresh() } catch (error: any) { toast.error(error?.message || tr('goals.goal_header_actions.could_not_delete_this_goal', 'Could not delete this goal')) }
  }
  // The learner files their own goal in a phase of their life plan.
  const mine = goal.subject?.id !== undefined && String(goal.subject.id) === String(session?.data?.user?.id)
  const { data: lifePlan, mutate: refreshLife } = useSWR(token && mine ? lifeUrl('/plan') : null, () => lifeApi.get(token))
  const phases = goal.status !== 'archived' ? lifePlan?.plan?.document.phases.filter((p) => !p.pass) || [] : []
  const inPhase = phases.length ? phaseOfGoal(lifePlan?.plan?.document, goal.goal_uuid) : null
  const moveTo = async (phaseId: string) => {
    try { await refreshLife(lifeApi.placeGoal(goal.goal_uuid, phaseId, token), { revalidate: false }) } catch (error: any) { toast.error(error?.message || tr('goals.goal_header_actions.could_not_move_this_goal', 'Could not move this goal')) }
  }
  const canReopen = finished && personal && can(goal, 'edit_plan_details')
  const canDelete = personal && can(goal, 'delete_plan')
  return <div className="flex flex-wrap items-center gap-2">
    <button type="button" onClick={() => setShareOpen(true)} className={chip}>
      {others.length ? <span className="flex -space-x-2" aria-hidden="true">{others.slice(0, 3).map((person, index) => <span key={person.collaborator_uuid || `owner-${index}`} className={cn('rounded-full ring-2', onPage ? 'ring-card' : 'ring-[var(--plan-deep)]')}><Avatar user={person.user} /></span>)}</span> : <UserPlus size={15} aria-hidden="true" />}
      <span className="max-w-40 truncate">{label}</span>
    </button>
    <GoalChatChip className={chip} />
    <span className="flex-1" />
    {coachWorking ? <span className={cn('flex min-h-10 items-center gap-1.5 px-1 text-xs font-bold', onPage ? 'text-foreground' : 'text-[var(--plan-deep-ink)]')} title={tr('goals.goal_header_actions.coach_s_suggestions_show_on', 'Coach’s suggestions show on the goal; ones you haven’t reviewed stay after the session ends')}>
      <span className="flex size-5 shrink-0 items-center justify-center" aria-hidden="true"><CoachFace emote="idle" size={20} tone={onPage ? undefined : 'light'} className="animate-pulse motion-reduce:animate-none" /></span>{tr('goals.goal_header_actions.coach_is_working_with_you', 'Coach is working with you')}
      {onEndCoach ? <button type="button" onClick={onEndCoach} aria-label={tr('goals.goal_header_actions.end_coach_s_session', 'End Coach’s session')} className={cn('ml-1 flex h-7 w-7 items-center justify-center rounded-lg', onPage ? 'bg-muted hover:bg-raised' : 'bg-black/15 hover:bg-black/25')}><X size={13} aria-hidden="true" /></button> : null}
    </span> : null}
    {onSettings ? <button type="button" onClick={onSettings} aria-label={tr('goals.goal_header_actions.goal_settings', 'Goal settings')} className={chip}><Settings2 size={16} aria-hidden="true" /></button> : null}
    {badge || canReopen || canDelete || onPlanWithCoach || goal.status === 'finished' || phases.length > 1 ? <DropdownMenu>
      <DropdownMenuTrigger asChild><button type="button" aria-label={tr('goals.goal_header_actions.goal_actions', 'Goal actions')} className={chip}><MoreHorizontal size={18} /></button></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {phases.length > 1 ? <DropdownMenuSub>
          <DropdownMenuSubTrigger><Map size={14} className="mr-2" />{tr('goals.goal_header_actions.move_to_a_phase', 'Move to a phase')}</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>{phases.map((phase) => <DropdownMenuItem key={phase.id} disabled={phase.id === inPhase} onSelect={() => void moveTo(phase.id)}>{phase.title}{phase.id === inPhase ? tr('goals.goal_header_actions.here_now', ' (here now)') : ''}</DropdownMenuItem>)}</DropdownMenuSubContent>
        </DropdownMenuSub> : null}
        {onPlanWithCoach ? <DropdownMenuItem onSelect={onPlanWithCoach}><CoachFace emote="idle" size={18} className="mr-2" />{tr('goals.goal_header_actions.plan_with_coach', 'Plan with Coach')}</DropdownMenuItem> : null}
        {badge ? <DropdownMenuItem asChild><a href={getUriWithOrg(orgslug, routePaths.org.discoverPlan(badge.template_uuid))}><Award size={14} className="mr-2" />{tr('goals.goal_header_actions.view_badge', 'View badge')}</a></DropdownMenuItem> : null}
        {goal.status === 'finished' ? <DropdownMenuItem asChild><a href={getUriWithOrg(orgslug, `/plans/${encodeURIComponent(goal.goal_uuid)}/story`)}><BookOpen size={14} className="mr-2" />{tr('goals.goal_stages.watch_your_story', 'Watch your story')}</a></DropdownMenuItem> : null}
        {canReopen ? <DropdownMenuItem onSelect={() => void reopen()}>{tr('goals.goal_header_actions.reopen_goal', 'Reopen goal')}</DropdownMenuItem> : null}
        {canDelete ? <DropdownMenuItem onSelect={() => void remove()} className="text-red-600">{tr('goals.goal_header_actions.delete_goal', 'Delete goal')}</DropdownMenuItem> : null}
      </DropdownMenuContent>
    </DropdownMenu> : null}
    <GoalShareDialog goal={goal} token={token} open={shareOpen} setOpen={setShareOpen} onLeft={onBack} />
  </div>
}
