'use client'

import React from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import useSWR, { preload, useSWRConfig } from 'swr'
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react'
import { useHub } from '@components/Hub/HubContext'
import { useCoachTips } from '@components/Hub/tips/CoachTips'
import { goalFirstLookTip } from '@components/Hub/tips/firstLookTips'
import { useLHSession } from '@components/Contexts/LHSessionContext'
import GeneralWrapperStyled from '@components/Objects/StyledElements/Wrappers/GeneralWrapper'
import GoalSwitcher from './GoalSwitcher'
import { Button } from '@components/ui/button'
import { Reveal, Skeleton } from '@components/ui/skeleton'
import GoalsHome from '@components/Goals/home/GoalsHome'
import { PlanHeader } from '@components/Plans/parts'
import { Tx } from '@components/Utils/useContentTranslation'
import useGoalCoachSession from '@components/Goals/edit/useGoalCoachSession'
import { GoalEditingProvider } from '@components/Goals/edit/GoalEditing'
import { GoalChatProvider } from '@components/Goals/chat/GoalChat'
import { GoalCoachBar, useCoachCatchUp } from '@components/Goals/coach/CoachNotes'
import { planVars } from '@components/Goals/planColors'
import { getUriWithOrg, routePaths } from '@services/config/config'
import { goalsApi, goalsUrl, goalUrl } from '@services/goals/goals'
import { lifeApi, lifeUrl } from '@services/life/life'
import { can, goalSteps, type Goal, type GoalSummary } from '@services/goals/types'
import { swrFetcher } from '@services/utils/ts/requests'
import { planJoiningApi, type HandedPlan } from '@services/goals/planJoining'
import GoalPath from './GoalPath'
import GoalHeaderActions from './GoalHeaderActions'
import { CoachWorking, GoalDetailChips, GoalNameField, GoalOptionsButton, OwnGoalChat, ownGoalHeader } from './OwnGoalHeader'
import { goalSource, summaryHeader, type HeaderGoal } from './GoalHeader'
import { phaseOfGoal } from './phases'
import { GoalPathSkeleton } from './GoalStepRow'
import useGoalColors from './useGoalColors'
import useStartGoal, { launchPath } from './useStartGoal'
import PersonalEmailPrompt from '@components/Objects/Account/emails/PersonalEmailPrompt'

import { tr } from '@/lib/tr'
const EMPTY: GoalSummary[] = []
const homeKey = () => goalsUrl('/home')
const isGroup = (goal: GoalSummary) => goal.target_kind === 'group'
const EASE_OUT = [0.22, 1, 0.36, 1] as const

/**
 * The body below the goal strip slides toward the goal being opened: right for a goal
 * further along the strip, left for one before it or for the overview.
 */
const swipe = {
  enter: ({ dir, still }: { dir: number; still: boolean }) => ({ opacity: 0, x: still ? 0 : dir * 40 }),
  center: { opacity: 1, x: 0, transition: { duration: 0.3, ease: EASE_OUT } },
  exit: ({ dir, still }: { dir: number; still: boolean }) => ({ opacity: 0, x: still ? 0 : dir * -40, transition: { duration: 0.18, ease: 'easeIn' as const } }),
}

/** Goals: the landing page, one goal's path, and editing a goal, chosen by the URL. */
export default function GoalsWorkspace({ orgslug, initialGoalUuid }: { orgslug: string; initialGoalUuid?: string }) {
  const session = useLHSession() as any
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const hub = useHub()
  const setSurface = hub?.setSurface
  const token: string | undefined = session?.data?.tokens?.access_token
  const viewerUserId = session?.data?.user?.id !== undefined ? Number(session.data.user.id) : undefined
  const [selectedUuid, setSelectedUuid] = React.useState(initialGoalUuid || '')
  const [selectedStepUuid, setSelectedStepUuid] = React.useState('')
  // The pinned header's height (it grows with a personal goal's why), so stage dividers and scrolling stop under it.
  const [headerNode, headerRef] = React.useState<HTMLDivElement | null>(null)
  const [headerHeight, setHeaderHeight] = React.useState(0)
  React.useEffect(() => {
    if (!headerNode || typeof ResizeObserver === 'undefined') return
    const update = () => setHeaderHeight(Math.round(headerNode.getBoundingClientRect().height))
    update()
    const observer = new ResizeObserver(update)
    observer.observe(headerNode)
    return () => observer.disconnect()
  }, [headerNode])
  useCoachCatchUp(token)

  // Coach's "Start a goal" lands here; the learner sets the goal up in the launch flow.
  const { startGoal, busy: startingGoal } = useStartGoal(orgslug, token)
  const hubStart = searchParams.get('hub_action') === 'create-plan' && Boolean(token)
  React.useEffect(() => {
    if (!hubStart) return
    const next = new URLSearchParams(window.location.search)
    next.delete('hub_action')
    window.history.replaceState({}, '', `${window.location.pathname}${next.size ? `?${next.toString()}` : ''}`)
    void startGoal()
  }, [hubStart]) // eslint-disable-line react-hooks/exhaustive-deps

  const { data: all = EMPTY, error: listError, isLoading, mutate: retryList } = useSWR<GoalSummary[]>(token ? goalsUrl('?include_finished=true') : null, () => goalsApi.list(token), { revalidateOnFocus: true })
  const { data: detail, error: detailError, mutate: retryDetail, isValidating: detailValidating } = useSWR<Goal>(token && selectedUuid ? goalUrl(selectedUuid) : null, () => goalsApi.get(selectedUuid, token))
  // Finished goals that have not greeted their learner yet (shared with This week's data).
  const { data: home } = useSWR<{ celebrations?: string[] }>(token ? homeKey() : null, (url: string) => swrFetcher(url, token))
  // The learner's life plan: goals sit in its phases.
  const { data: lifePlan } = useSWR(token ? lifeUrl('/plan') : null, () => lifeApi.get(token))
  const life = lifePlan?.plan?.document || null
  const goals = React.useMemo(() => all.filter((goal) => goal.status !== 'finished'), [all])
  const finished = React.useMemo(() => all.filter((goal) => goal.status === 'finished' && !isGroup(goal)), [all])
  const { getGoalColor, setGoalColor } = useGoalColors(all, viewerUserId)
  // Goals that open here (not group rows), in the order the strip shows them. A goal an
  // organization handed the learner waits under Invitations until they accept it.
  const stripGoals = React.useMemo(() => goals.filter((goal) => !isGroup(goal) && goal.status !== 'pending'), [goals])
  const { cache } = useSWRConfig()
  const reduceMotion = useReducedMotion()

  React.useEffect(() => {
    const segments = (pathname.split('/plans')[1] || '').split('/').filter(Boolean)
    if (segments.length > 1) return
    setSelectedUuid(decodeURIComponent(segments[0] || ''))
    // A link can open a goal at one step (This week, Coach): /plans/{goal}?step={step}.
    const params = new URLSearchParams(window.location.search)
    setSelectedStepUuid(params.get('step') || '')
  }, [pathname])

  // Tell Coach what the learner is looking at: their goals, or one goal and the steps in view.
  React.useEffect(() => {
    if (!setSurface) return
    if (!selectedUuid) {
      setSurface({ path: pathname, label: tr('goals.goals_workspace.goals', 'Goals'), hint: { surface: 'goals', visible_ids: stripGoals.slice(0, 8).map((goal) => goal.goal_uuid) } })
      return () => setSurface(null)
    }
    if (!detail || detail.goal_uuid !== selectedUuid) { setSurface(null); return }
    const visible = new Set<string>()
    const publish = () => setSurface({
      path: pathname, label: detail.title,
      selectionLabel: goalSteps(detail).find((step) => step.step_uuid === selectedStepUuid)?.title,
      hint: { surface: 'goal', entity_id: detail.goal_uuid, selected_step_id: selectedStepUuid || undefined, visible_ids: [...visible].slice(0, 20) },
    })
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const id = (entry.target as HTMLElement).dataset.stepShell!
        if (entry.isIntersecting) visible.add(id); else visible.delete(id)
      }
      publish()
    })
    document.querySelectorAll('[data-step-shell]').forEach((node) => observer.observe(node))
    publish()
    return () => { observer.disconnect(); setSurface(null) }
  }, [detail, stripGoals, selectedUuid, selectedStepUuid, pathname, setSurface])

  // A goal finished since the learner last looked greets them with its story, once.
  const storyDue = Boolean(detail && detail.goal_uuid === selectedUuid && viewerUserId !== undefined && detail.subject?.id === viewerUserId && home?.celebrations?.includes(detail.goal_uuid))
  React.useEffect(() => {
    if (storyDue) router.replace(getUriWithOrg(orgslug, `/plans/${encodeURIComponent(selectedUuid)}/story`))
  }, [storyDue, selectedUuid, orgslug, router])

  // The goal's first-look tip (CH-23) is the learner's own: a team member or staff opening it gets none (FEED-772).
  const offerTip = useCoachTips()?.offer
  const theirOwnGoal = Boolean(detail && detail.goal_uuid === selectedUuid && viewerUserId !== undefined && detail.subject?.id === viewerUserId)
  React.useEffect(() => {
    const tip = goalFirstLookTip(pathname, theirOwnGoal)
    if (!tip || !offerTip) return
    const timer = window.setTimeout(() => offerTip(tip), 700)
    return () => window.clearTimeout(timer)
  }, [pathname, theirOwnGoal, offerTip])
  const choose = (goal: GoalSummary | Goal) => {
    const assignment = (goal as GoalSummary).assignment_uuid
    if ((goal as GoalSummary).target_kind === 'group' && assignment) { router.push(getUriWithOrg(orgslug, `/plans/groups/${assignment}`)); return }
    if (goal.status === 'draft') { router.push(getUriWithOrg(orgslug, launchPath(goal.goal_uuid))); return }
    setSelectedUuid(goal.goal_uuid)
    setSelectedStepUuid('')
    window.history.pushState({}, '', getUriWithOrg(orgslug, `/plans/${encodeURIComponent(goal.goal_uuid)}`))
  }
  const clear = () => {
    setSelectedUuid('')
    setSelectedStepUuid('')
    window.history.pushState({}, '', getUriWithOrg(orgslug, '/plans'))
  }
  // Coach's session on the open goal: its suggestions show on the goal as they come.
  const coach = useGoalCoachSession({ goal_uuid: selectedUuid, title: detail?.title || '' }, token)
  // A draft opened by its link goes back to setting it up, once the goal is fresh: a copy cached
  // while the launch flow ran would otherwise bounce a goal that just went live.
  React.useEffect(() => {
    if (!detailValidating && detail?.status === 'draft' && detail.goal_uuid === selectedUuid) router.replace(getUriWithOrg(orgslug, launchPath(detail.goal_uuid)))
  }, [detail, detailValidating, selectedUuid, orgslug, router])

  // Fetch a goal as soon as the learner reaches for it, so it is usually there by the click.
  const prefetch = (goal: GoalSummary) => {
    const key = token && goal.goal_uuid && !isGroup(goal) ? goalUrl(goal.goal_uuid) : null
    if (key && !cache.get(key)?.data) void preload(key, () => goalsApi.get(goal.goal_uuid, token)).catch(() => undefined)
  }

  // Which view the body shows, and which way it moved to get there.
  const viewKey = !selectedUuid ? 'overview' : `goal:${selectedUuid}`
  const place = (key: string) => {
    if (key === 'overview') return -1
    const index = stripGoals.findIndex((goal) => goal.goal_uuid === key.split(':').slice(1).join(':'))
    return index < 0 ? stripGoals.length : index
  }
  const [motionState, setMotionState] = React.useState({ key: viewKey, dir: 1, still: true })
  if (motionState.key !== viewKey) {
    setMotionState({ key: viewKey, dir: Math.sign(place(viewKey) - place(motionState.key)) || 1, still: Boolean(reduceMotion) })
  }

  if (!token && session?.status !== 'loading') return <SignedOut orgslug={orgslug} invited={searchParams.get('invited') || undefined} />

  const failed = (message: string, retry: () => void) => <div className="rounded-2xl border-2 border-border bg-card p-5" role="alert"><p className="text-sm">{message}</p><Button variant="surface" className="mt-3" onClick={retry}>{tr('goals.goals_workspace.try_again', 'Try again')}</Button></div>
  const ready = Boolean(detail) && detail!.goal_uuid === selectedUuid
  const goal = ready ? detail! : null
  const isSubject = Boolean(goal && viewerUserId !== undefined && goal.subject?.id === viewerUserId)
  // Until the full goal arrives, its header renders from the goal list's summary.
  const summary = stripGoals.find((item) => item.goal_uuid === selectedUuid) || finished.find((item) => item.goal_uuid === selectedUuid)
  const header: HeaderGoal | null = summary
    ? { ...summaryHeader(summary), ...(goal ? { title: goal.title, description: goal.description, icon: goal.icon } : {}) }
    : goal ? { goal_uuid: goal.goal_uuid, title: goal.title, description: goal.description, icon: goal.icon, is_subject: isSubject, subject: goal.subject } : null
  const badge = header?.badge || goal?.badge || null
  const celebrating = Boolean(goal && isSubject && home?.celebrations?.includes(goal.goal_uuid))
  const color = getGoalColor(selectedUuid)

  // A goal of the learner's own goes back to its phase; one they help with goes back to Plans.
  const backPhase = life && isSubject && selectedUuid ? life.phases.find((item) => item.id === phaseOfGoal(life, selectedUuid)) : undefined

  let content: React.ReactNode
  if (!selectedUuid) content = listError ? failed(tr('lit.goals_workspace.your_goals_could_not_load', 'Your goals could not load.'), () => void retryList()) : isLoading ? <Skeleton className="h-64 rounded-3xl" /> : <GoalsHome orgslug={orgslug} token={token} goals={goals} finished={finished} life={life} choose={choose} onIntent={prefetch} getGoalColor={getGoalColor} onCreate={(phaseId) => void startGoal(phaseId)} creating={startingGoal} />
  else if (detailError) content = failed(tr('lit.goals_workspace.this_goal_could_not_load', 'This goal could not load. It may no longer be available to you.'), () => void retryDetail())
  else {
    // Opening a goal: the header is already up; its steps fade in where the placeholder was.
    let body: React.ReactNode = null
    if (!goal) { /* the placeholder shows until it arrives */ }
    else if (celebrating) { /* the story opens; the placeholder shows until it does */ }
    else body = <GoalPath cards goal={goal} color={color} badge={badge} selectedUuid={selectedStepUuid} onSelect={setSelectedStepUuid}
      own={goal.ownership === 'personal' && can(goal, 'delete_plan')} viewer={{ orgslug, token, viewerUserId }}
      perspective={!isSubject && can(goal, 'complete_restricted_objectives') ? 'staff' : 'learner'} />
    content = <Reveal ready={ready} fallback={<GoalPathSkeleton />}>{body}</Reveal>
  }

  const backToPhase = backPhase ? () => router.push(getUriWithOrg(orgslug, routePaths.org.phase(backPhase.id))) : undefined
  const providers = (children: React.ReactNode) => <LayoutGroup id="plans">
    <GoalEditingProvider goal={goal} token={token} color={color} setColor={isSubject && goal ? (next: string) => setGoalColor(goal.goal_uuid, next) : undefined}>
      <GoalChatProvider scope={{ goal }} token={token} orgslug={orgslug}>{children}</GoalChatProvider>
    </GoalEditingProvider>
  </LayoutGroup>
  const coachBar = goal && goal.ownership === 'personal' && goal.status === 'active' && viewerUserId !== undefined && goal.owner?.id === viewerUserId && !celebrating ? <GoalCoachBar goalUuid={goal.goal_uuid} token={token} /> : null

  // One goal (DEV-323): the plan header (D-33) over a centered column of its steps. No right panel (Henry, 2026-12-08):
  // a step opens its tray as a sheet on a phone and a centered modal wider.
  // A learner's own goal (New goal round 1): the name goes in the header's title, Why it matters and By when sit under
  // it, and one ⋯ holds the goal's options in place of the plan switcher and the chips under the header.
  const own = ownGoalHeader(goal) && isSubject && !celebrating ? goal : null
  if (selectedUuid) return <GeneralWrapperStyled wide>
    <main className="-m-6 [--plan-header-h:104px] sm:[--plan-header-h:112px] md:[--plan-header-h:124px]" style={headerHeight ? { ['--plan-header-h' as string]: `${headerHeight}px` } : undefined}>
      {providers(<div className="min-w-0 pb-16">
        {/* The header stays pinned, back and switcher in reach, while the path scrolls under it. Past phone width it's
            a rounded card inset from the content area's edges, so it sits inside the frame's curved corner. */}
        <div ref={headerRef} data-plan="" style={planVars(color)} className="sticky top-[calc(var(--test-persona-bar-h,0px)+var(--join-banner-h,0px))] z-30 bg-background md:px-3 md:pt-3">
          {header ? <PlanHeader eyebrow={backPhase?.title || goalSource(header)}
            title={own?.unnamed ? <GoalNameField key={own.goal_uuid} goal={own} token={token} /> : header.organization ? <Tx text={header.title} /> : header.title}
            onBack={backToPhase || clear} backLabel={tr('goals.goals_workspace.back_to', 'Back to {{title}}', { title: backPhase ? backPhase.title : tr('lit.goals_workspace.plans', 'Plans') })}
            progress={goal?.progress || summary?.progress}
            end={own ? <GoalOptionsButton goal={own} token={token} orgslug={orgslug} color={color} setColor={(next: string) => setGoalColor(own.goal_uuid, next)} onBack={backToPhase || clear} />
              : <GoalSwitcher round goals={stripGoals} life={life} currentUuid={selectedUuid} colorOf={getGoalColor} onChoose={choose} backPhase={backPhase} onBackToPhase={backToPhase} />}
            className="md:rounded-[20px]">{own ? <GoalDetailChips goal={own} token={token} /> : null}</PlanHeader>
            : <Skeleton className="h-[104px] rounded-none sm:h-[112px] md:rounded-[20px]" />}
        </div>
        <div className="mx-auto flex w-full max-w-[592px] flex-col gap-3 px-4 pt-3">
          {/* Why the goal matters, the learner's own words from setting it up, stays in view under the header. */}
          {header?.description && !own ? <p className="line-clamp-2 px-1 text-sm text-muted-foreground">{header.organization ? <Tx text={header.description} /> : header.description}</p> : null}
          {own && coach.session ? <CoachWorking onEnd={() => void coach.end()} /> : null}
          {own ? <OwnGoalChat goal={own} token={token} /> : null}
          {goal && !celebrating && !own ? <GoalHeaderActions onPage orgslug={orgslug} goal={goal} badge={badge} token={token} onBack={clear} coachWorking={Boolean(coach.session)} onEndCoach={() => void coach.end()}
            onPlanWithCoach={coach.available && goal.ownership === 'personal' && can(goal, 'delete_plan') && can(goal, 'edit_structure') && !coach.session ? () => void coach.start() : undefined} /> : null}
          {/* A learner's own one-checklist goal has no Coach bar; Coach's first look still runs, once it has a name, for its ideas. */}
          {own && own.stages.length <= 1 ? (coachBar && !own.unnamed ? <GoalCoachBar quiet goalUuid={own.goal_uuid} token={token} /> : null) : coachBar}
          {content}
        </div>
      </div>)}
    </main>
  </GeneralWrapperStyled>

  return <GeneralWrapperStyled>
    <main className="pb-16">
      <h1 className="sr-only">{tr('goals.goals_workspace.plans', 'Plans')}</h1>
      {providers(<>
        <PersonalEmailPrompt />
        {/* Clips the swipe between views at the page edges, not the content edges, so full-width bands still reach them. */}
        <div className="relative -mx-6 mt-8 overflow-x-clip px-6">
          <AnimatePresence initial={false} mode="popLayout" custom={motionState}>
            <motion.div key={viewKey} custom={motionState} variants={swipe} initial="enter" animate="center" exit="exit">
              {content}
            </motion.div>
          </AnimatePresence>
        </div>
      </>)}
    </main>
  </GeneralWrapperStyled>
}

/**
 * Plans, signed out. Opened from a "gave you a plan" email (?invited=<goal>), it names the school
 * and the plan and, since that email only goes to someone with an account, offers signing in or
 * setting a password rather than a sign-up that would say the email already exists (DEV-42).
 */
function SignedOut({ orgslug, invited }: { orgslug: string; invited?: string }) {
  const back = getUriWithOrg(orgslug, invited ? `/plans?${new URLSearchParams({ invited })}` : '/plans')
  const next = encodeURIComponent(back)
  const { data: handed } = useSWR<HandedPlan>(invited ? ['handed-plan', invited] : null, () => planJoiningApi.handed(invited!), { shouldRetryOnError: false, revalidateOnFocus: false })
  if (invited && handed) {
    const school = handed.org_name || tr('goals.goals_workspace.your_school', 'Your school')
    return <GeneralWrapperStyled><div className="py-24 text-center">
      <p className="text-sm font-bold uppercase tracking-wide text-muted-foreground">{school}</p>
      <h1 className="mt-2 text-3xl font-extrabold">{tr('goals.goals_workspace.gave_you_plan', '{{school}} gave you {{plan}}', { school, plan: handed.plan_title })}</h1>
      <p className="mx-auto mt-3 max-w-md text-sm text-muted-foreground">{tr('goals.goals_workspace.sign_in_to_accept', 'You already have a Life2Launch account with the address this was sent to. Sign in to accept it. Never set a password? Set one now with that address.')}</p>
      <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
        <Button asChild variant="brand"><Link href={`/login?next=${next}`}>{tr('goals.goals_workspace.sign_in_to_accept_button', 'Sign in to accept')}</Link></Button>
        <Button asChild variant="surface"><Link href="/forgot?set=1">{tr('goals.goals_workspace.set_a_password', 'Set a password')}</Link></Button>
      </div>
    </div></GeneralWrapperStyled>
  }
  return <GeneralWrapperStyled><div className="py-24 text-center">
    <h1 className="text-3xl font-extrabold">{tr('goals.goals_workspace.sign_in_to_see_your', 'Sign in to see your goals')}</h1>
    <p className="mx-auto mt-3 max-w-md text-sm text-muted-foreground">{tr('goals.goals_workspace.use_the_email_that_received', 'Use the email that received your invitation. New here? Create an account and your pending goal will be waiting.')}</p>
    <div className="mt-6 flex justify-center gap-3">
      <Button asChild variant="brand"><Link href={`/login?next=${next}`}>{tr('goals.goals_workspace.sign_in', 'Sign in')}</Link></Button>
      <Button asChild variant="surface"><Link href={`/signup?next=${next}`}>{tr('goals.goals_workspace.create_account', 'Create account')}</Link></Button>
    </div>
  </div></GeneralWrapperStyled>
}
