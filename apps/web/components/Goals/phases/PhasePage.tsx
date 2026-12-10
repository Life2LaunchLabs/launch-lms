'use client'
/* eslint-disable no-unused-vars -- parameter names in function types */

import React from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import useSWR from 'swr'
import { ChevronRight, Compass, Flag, MoreHorizontal, Plus, Sparkles } from 'lucide-react'
import { useLHSession } from '@components/Contexts/LHSessionContext'
import GeneralWrapperStyled from '@components/Objects/StyledElements/Wrappers/GeneralWrapper'
import { Button } from '@components/ui/button'
import { Skeleton } from '@components/ui/skeleton'
import { useAsk } from '@components/ui/ask-dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@components/ui/dropdown-menu'
import { phaseOfGoal, phaseTimes, type PhaseTime } from '@components/Goals/learner/phases'
import useGoalColors from '@components/Goals/learner/useGoalColors'
import useStartGoal from '@components/Goals/learner/useStartGoal'
import useLifeNumbers from '@components/LifePlan/useLifeNumbers'
import { getUriWithOrg, routePaths } from '@services/config/config'
import { goalsApi, goalsUrl } from '@services/goals/goals'
import type { GoalSummary } from '@services/goals/types'
import type { Activity, Career, LifeDoc, Phase } from '@services/life/life'
import { PhotoCredit, coverOf } from './PhaseCover'
import PhaseToday from './PhaseToday'
import PhaseTools, { toolsCount, toolsState } from './PhaseTools'
import { todayList } from './today'
import { PhaseHeader, PhaseTabs, phaseHeaderFloat, type PhaseTab } from '@components/Plans/phase-parts'
import { goalsHomeApi, phaseGoalsKey } from '@services/goals/home'
import { uploadMediaAsset } from '@services/media/library'
import { toast } from 'react-hot-toast'
import { cn } from '@/lib/utils'
import { addBetween, ancestors, byId, kids, normalize, parents, remove as removePhase, whenOf } from './graph'
import { routeDoc, setLength, setStart, showWayTo } from './dates'
import { TimeEditor, spanText } from './PhaseTime'
import { getShown, setShown } from './way'
import { activityText, kindFor, livingLabel, planStarter, suggestTitle } from './setup'
import { useHub } from '@components/Hub/HubContext'
import EstimatesDialog, { type EstimatesMode } from '@components/LifePlan/EstimatesDialog'
import { ActivityPicker } from './PhasePickers'
import ResidencePicker from './planning/ResidencePicker'
import { residenceOf, setResidence } from './residence'
import { PlacePicker } from '@components/LifePlan/PhaseForm'
import PhaseInsights, { useCareers } from './PhaseInsights'
import { PhaseResources, usePhaseSuggestions } from './PhaseSuggestions'
import PhaseDetails, { type DetailKey } from './planning/PhaseDetails'
import { pickedNext } from './planning/areas'
import useLifePlan from './useLifePlan'
import { thresholdApi, thresholdKey } from '@services/life/thresholds'
import { THRESHOLD_SECTIONS } from '@components/Plans/threshold-parts/sections'
import Invitations from '@components/Goals/home/Invitations'
import SharedWithYou from '@components/LifePlan/SharedWithYou'

import { EducationPlanEntry } from '@components/Epp/SupportAsk'
import { tr } from '@/lib/tr'
const EMPTY: GoalSummary[] = []
const lower = (title: string) => title.charAt(0).toLowerCase() + title.slice(1)
const due = (date?: string | null) => (date ? new Date(`${date.slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }) : '')


/**
 * One phase: its picture, then planning the phase (Details, Budget, Threshold, Resources) kept apart from its
 * goals and above them (PH-11), then the goals. The details are changed from one place (PH-15).
 */
export default function PhasePage({ orgslug, phaseId }: { orgslug: string; phaseId: string }) {
  const session = useLHSession() as any
  const token: string | undefined = session?.data?.tokens?.access_token
  const viewerUserId = session?.data?.user?.id !== undefined ? Number(session.data.user.id) : undefined
  const router = useRouter()
  const params = useSearchParams()
  const pathname = usePathname()
  const asked = params.get('tab')
  const tab: PhaseTab = asked === 'resources' || asked === 'tools' ? asked : 'goals'
  const setTab = (next: PhaseTab) => {
    const query = new URLSearchParams(params.toString())
    if (next === 'goals') query.delete('tab'); else query.set('tab', next)
    query.delete('res'); query.delete('r')
    router.replace(`${pathname}${query.size ? `?${query}` : ''}`, { scroll: false })
  }
  const ask = useAsk()
  const hub = useHub()
  const { doc: raw, isLoading, error, change } = useLifePlan(token)
  const doc = React.useMemo(() => (raw?.phases?.length ? normalize(raw) : raw), [raw])
  const { data: all = EMPTY, isLoading: goalsLoading } = useSWR<GoalSummary[]>(token ? goalsUrl('?include_finished=true') : null, () => goalsApi.list(token), { revalidateOnFocus: true })
  // Each open goal with the steps that need the learner, in phase-page order (PH-03 to PH-08).
  const { data: rows = [], isLoading: rowsLoading } = useSWR(token ? phaseGoalsKey() : null, () => goalsHomeApi.phaseGoals(token), { revalidateOnFocus: true })
  const { getGoalColor } = useGoalColors(all, viewerUserId)
  // TR-12: goals to finish before the move are marked on the phase page.
  const { data: threshold } = useSWR(token ? thresholdKey(phaseId) : null, () => thresholdApi.get(phaseId, token), { revalidateOnFocus: false, shouldRetryOnError: false })
  const thresholdGoals = React.useMemo(() => new Set((threshold?.goals || []).map((g) => g.goal_uuid)), [threshold])
  const { startGoal, busy } = useStartGoal(orgslug, token)
  // The budget reads the route through this phase as one line.
  const line = React.useMemo(() => (doc?.phases?.length && byId(doc, phaseId) ? routeDoc(doc, phaseId) : null), [doc, phaseId])
  const { projection, catalog } = useLifeNumbers(line, token)
  const photos = catalog?.place_photos
  const fileInput = React.useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = React.useState(false)
  const [details, setDetails] = React.useState<{ editing: DetailKey | null } | null>(null)
  const actDraft = React.useRef<Activity | null>(null)
  const suggestions = usePhaseSuggestions(phaseId)
  // Estimates: open to start the budget, or after a pick changed (base = the phase before). `waiting` keeps a change put off with Not now.
  const [est, setEst] = React.useState<{ mode: EstimatesMode; base: Phase | null; auto?: boolean } | null>(null)
  const [waiting, setWaiting] = React.useState<Phase | null>(null)
  const applied = React.useRef(false)
  const phaseNow = doc && byId(doc, phaseId)
  const careers = useCareers(phaseNow || ({ activities: [] } as any), token)
  // Opening a phase shows the way to it, so its dates (and the budget's) are the dates on that way.
  const hasPhase = !!phaseNow
  React.useEffect(() => {
    if (!doc || !hasPhase) return
    const now = getShown(), next = showWayTo(doc, phaseId, now)
    if (JSON.stringify(next) !== JSON.stringify(now)) setShown(next)
  }, [phaseId, hasPhase]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!token || isLoading) return <GeneralWrapperStyled><div className="space-y-6"><Skeleton className="h-8 w-24" /><Skeleton className="h-72 w-full rounded-[28px]" /><Skeleton className="h-64 w-full" /></div></GeneralWrapperStyled>
  const time = phaseTimes(doc).find((item) => item.phase.id === phaseId)
  if (error || !doc || !time || !line) return <GeneralWrapperStyled><div className="py-16 text-center">
    <p className="text-lg font-bold">{error ? tr('goals.phase_page.your_plan_couldn_t_load', 'Your plan couldn’t load. Try again in a moment.') : tr('goals.phase_page.this_phase_isn_t_in', 'This phase isn’t in your plan anymore.')}</p>
    <Button variant="brand" className="mt-4" asChild><Link href={getUriWithOrg(orgslug, routePaths.org.plans())}>{tr('goals.phase_page.back_to_plans', 'Back to Plans')}</Link></Button>
  </div></GeneralWrapperStyled>

  const { phase } = time
  // Goals the learner works toward, in this phase. A goal filed nowhere sits in the phase they're in.
  const mine = all.filter((goal) => goal.is_subject && goal.target_kind !== 'group' && goal.status !== 'pending' && goal.status !== 'draft')
  const here = mine.filter((goal) => phaseOfGoal(doc, goal.goal_uuid) === phase.id)
  const active = here.filter((goal) => goal.status !== 'finished')
  const done = here.filter((goal) => goal.status === 'finished')
  const mapHref = getUriWithOrg(orgslug, routePaths.org.planMap(phase.id))

  /** Change this phase in place, then save. A new place, living or activity offers the estimates it changes in the budget. */
  const edit = async (fn: (p: Phase) => void, opts: { picks?: boolean; retitle?: boolean } = {}) => {
    let base: Phase | null = null, auto = false
    const saved = await change((next) => {
      const map = normalize(next)
      const p = byId(map, phase.id)
      if (!p) return
      base = structuredClone(p)
      auto = !!map.auto_estimates
      const before = suggestTitle(p)
      fn(p)
      if (opts.retitle && p.title === before) p.title = suggestTitle(p)
      if (opts.picks) p.kind = kindFor(p.activities)
      Object.assign(next, map)
    })
    const b = base as Phase | null
    if (saved && opts.picks && b?.lines.length) { setWaiting(null); setEst({ mode: 'change', base: b, auto }) }
    return saved
  }
  /** Lines from the Estimates dialog become the phase's budget; "don't ask" is kept on the plan. */
  const applyEstimates = (lines: Phase['lines'], { dontAsk }: { dontAsk: boolean }) => {
    setWaiting(null)
    applied.current = true
    void change((next) => {
      const map = normalize(next)
      const p = byId(map, phase.id)
      if (!p) return
      p.lines = lines
      if (dontAsk) map.auto_estimates = true
      Object.assign(next, map)
    })
  }

  /** How long it lasts, or when it starts (which is when the phase before it ends). */
  const lengthTo = (months: number) => change((next) => { Object.assign(next, setLength(normalize(next), phase.id, months)) })
  const startAt = (month: number) => change((next) => { Object.assign(next, setStart(normalize(next), phase.id, month).doc) })

  const remove = async () => {
    const goals = here.length ? ` Its ${here.length === 1 ? 'goal moves' : `${here.length} goals move`} to the phase you’re in.` : ''
    if (!(await ask.confirm({ title: tr('goals.phase_page.remove_title', 'Remove "{{title}}"?', { title: phase.title }), body: `Its budget and the one-time money in it go too.${goals}`, action: tr('lit.phase_page.remove_phase', 'Remove phase'), danger: true }))) return
    const saved = await change((next) => { Object.assign(next, removePhase(normalize(next), phase.id)) })
    if (saved) router.push(getUriWithOrg(orgslug, routePaths.org.plans()))
  }

  // Planning a phase is a conversation Coach opens about the phase; nothing is sent in the person's name (DEV-113).
  const planWithCoach = hub ? () => hub.open({ starter: planStarter(phase, phase.undated ? undefined : spanText(doc, phase)) }) : undefined
  const gaps = careerGaps(doc, phase, careers)
  const nexts = kids(doc, phase.id)
  // D-29: the Threshold card shows the option chosen in the threshold, or the only one there is (TR-11, PH-17).
  const chosen = threshold?.choice ? threshold.options.find((o) => o.id === threshold.choice)?.title : null
  const picked = pickedNext(nexts)
  const lineHere = byId(line, phase.id) || phase
  const budgetHref = getUriWithOrg(orgslug, routePaths.org.phaseBudget(phase.id))
  const openBudget = () => { if (phase.lines.length) router.push(budgetHref); else setEst({ mode: 'start', base: null }) }
  const openThreshold = () => router.push(getUriWithOrg(orgslug, routePaths.org.phaseThreshold(phase.id)))
  // DEV-353: the page's three parts. Goals (the Today list) is home; the others keep their place in the address.
  const shownRows = rows.filter((row) => here.some((goal) => goal.goal_uuid === row.goal_uuid && !goal.unnamed))
  const today = todayList(shownRows)
  const tools = toolsState({ phase, line, lineHere, projection, threshold: { open: threshold?.unlocked.length || 1, total: THRESHOLD_SECTIONS.length, chosen: chosen || picked?.title } })
  const fresh = (suggestions.data?.picks || []).filter((item) => !item.is_saved).length
  const savedCount = suggestions.data?.list?.count || 0
  const tabs = [
    { key: 'goals' as const, label: tr('goals.goals_workspace.goals', 'Goals'), progress: { done: today.count.done, total: today.count.total } },
    { key: 'resources' as const, label: tr('plans.planning.resources', 'Resources'), line: fresh ? tr('plans.planning.new', '{{count}} new', { count: fresh }) : savedCount ? tr('plans.planning.saved', '{{count}} saved', { count: savedCount }) : tr('plans.planning.find_some', 'Find some') },
    { key: 'tools' as const, label: tr('plans.today.tools', 'Tools'), progress: toolsCount(tools) },
  ]
  // An editor in the details sheet goes back to the list when it's done (PH-15).
  const closeEditor = () => setDetails((open) => open && { editing: null })
  // Done keeps a half-made pick (a job and employer not yet confirmed with the chip), as picking it would.
  const addActivity = (a: Activity) => { actDraft.current = null; void edit((p) => { p.activities = [...(p.activities || []), a] }, { picks: true, retitle: true }); closeEditor() }
  const editorFor = (key: DetailKey) => <>
    {key === 'name' ? <><NameField title={phase.title} onDone={(title) => { if (title.trim() && title !== phase.title) void edit((p) => { p.title = title.trim() }); closeEditor() }} /></> : null}
    {key === 'date' ? <><TimeEditor doc={doc} phase={phase} fixed={time.when === 'done' ? 'all' : time.when === 'now' ? 'start' : null} onLength={(m) => { void lengthTo(m) }} onStart={(m) => { void startAt(m) }} /></> : null}
    {key === 'place' ? <><PlacePicker token={token} value={phase.place || null} label={phase.place_label || ''} onPick={(pl) => { void edit((p) => { p.place = pl?.key || null; p.place_label = pl?.label || ''; p.places = [] }, { retitle: true, picks: true }); closeEditor() }} /></> : null}
    {key === 'residence' ? <ResidencePicker value={residenceOf(phase)} onDone={(r) => { void edit((p) => setResidence(p, r), { picks: true, retitle: true }); closeEditor() }} /> : null}
    {key === 'doing' ? <>{(phase.activities || []).length ? <ul className="grid gap-1.5">{phase.activities!.map((a, i) => <li key={i} className="flex items-center gap-2 rounded-xl bg-muted px-3 py-2 font-bold"><span className="flex-1">{activityText(a)}</span>
        <button type="button" className="text-sm font-bold text-muted-foreground hover:text-destructive" onClick={() => { void edit((p) => { p.activities = (p.activities || []).filter((_, j) => j !== i) }, { picks: true, retitle: true }) }}>{tr('goals.upload.remove', 'Remove')}</button></li>)}</ul> : null}
      <p className="text-sm font-bold text-muted-foreground">{phase.activities?.length ? tr('goals.phase_page.add_another_two_jobs_school', 'Add another (two jobs, school and a job: all fine)') : tr('goals.phase_page.pick_one', 'Pick one')}</p>
      <ActivityPicker token={token} onDraft={(a) => { actDraft.current = a }} onPick={addActivity} /></> : null}
    {key === 'insights' ? <PhaseInsights phase={phase} token={token} careers={careers} /> : null}
  </>

  const goalsTab = <div className="flex flex-col gap-6">
    {goalsLoading || rowsLoading ? <div className="grid gap-3"><Skeleton className="h-8 w-40" /><Skeleton className="h-40 rounded-[20px]" /><Skeleton className="h-16 rounded-[18px]" /></div>
      : <PhaseToday rows={shownRows} goals={active.filter((goal) => !goal.unnamed)} finished={done} colorOf={getGoalColor} orgslug={orgslug} threshold={thresholdGoals}
        onAdd={() => void startGoal(phase.id)} busy={busy} empty={<div className="rounded-[22px] border-2 border-dashed border-border px-5 py-8 text-center">
        <p className="font-bold">{time.when === 'done' ? tr('goals.phase_page.no_goals_were_left_open', 'No goals were left open in {{lower}}.', { lower: lower(phase.title) }) : time.when === 'now' ? tr('goals.phase_page.what_are_you_working_toward', 'What are you working toward right now?') : tr('goals.phase_page.what_has_to_happen_first', 'What has to happen first?')}</p>
        <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{planWithCoach ? tr('goals.phase_page.plan_it_with_coach_hint', 'Plan it out with Coach, say it in your own words, or pick one from Discover and earn a badge for it.') : tr('goals.phase_page.say_it_in_your_own', 'Say it in your own words, or pick one from Discover and earn a badge for it.')}</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {planWithCoach && time.when !== 'done' ? <Button variant="brand" size="sm" onClick={planWithCoach}><Sparkles size={15} />{tr('goals.phase_page.plan_it_with_coach', 'Plan it with Coach')}</Button> : null}
          <Button variant="surface" size="sm" onClick={() => void startGoal(phase.id)} disabled={busy}><Plus size={15} />{tr('goals.phase_page.create_your_own', 'Create your own')}</Button>
          <Button variant="ghost" size="sm" asChild><Link href={getUriWithOrg(orgslug, '/discover')}><Compass size={15} />{tr('goals.phase_page.discover', 'Discover')}</Link></Button>
        </div>
      </div>} />}
    {time.when === 'now' && active.length === 0 && done.length && nexts[0] ? <Button variant="surface" className="w-fit" asChild><Link href={getUriWithOrg(orgslug, routePaths.org.phase(nexts[0].id))}>{tr('goals.phase_page.all_done_here_look_at', 'All done here. Look at {{title}}', { title: nexts[0].title })}<ChevronRight size={15} /></Link></Button> : null}
    {/* Plans shared with the learner and invitations, one line each, in the phase they belong to (PH-18). */}
    {whenOf(doc, phase) === 'now' ? <div className="flex flex-col gap-3"><SharedWithYou token={token} /><Invitations token={token} orgslug={orgslug} compact /></div> : null}
    {/* The learner's Education Plan, one tap away (PH-19), or a school's ask while it waits (DEV-111). */}
    <EducationPlanEntry orgslug={orgslug} />
  </div>

  const toolsTab = <div className="flex flex-col gap-4">
    {waiting || doc.auto_estimates ? <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {waiting ? <button type="button" onClick={() => setEst({ mode: 'change', base: waiting })} className="inline-flex w-fit items-center gap-1.5 rounded-full bg-[color-mix(in_srgb,var(--org-primary-color)_14%,transparent)] px-3 py-1.5 text-sm font-bold text-[var(--org-primary-color)]"><Sparkles size={15} aria-hidden="true" />{tr('goals.phase_page.budget_changes_to_look_at', 'Budget changes to look at')}</button> : null}
      {doc.auto_estimates ? <p className="px-1 text-xs text-muted-foreground">{tr('goals.phase_page.estimate_changes_update_your_budget', 'Estimate changes update your budget without asking.')}{' '}<button type="button" className="font-bold text-[var(--org-primary-color)] underline-offset-2 hover:underline" onClick={() => { void change((next) => { next.auto_estimates = false }) }}>{tr('goals.phase_page.ask_me_next_time', 'Ask me next time')}</button></p> : null}
    </div> : null}
    {gaps.length ? <div className="grid auto-cols-[minmax(min(260px,82%),1fr)] grid-flow-col gap-2.5 overflow-x-auto p-0.5 pb-1.5">
      {gaps.map((g) => <button key={g.title} type="button" onClick={() => { void change((next) => { Object.assign(next, g.fix(normalize(next))) }) }} className="flex items-center gap-3 rounded-[18px] bg-amber-100 px-3.5 py-3 text-left text-amber-950 dark:bg-amber-500/15 dark:text-amber-100">
        <span className="grid size-[38px] shrink-0 place-items-center rounded-xl bg-white/60 text-amber-700 dark:bg-white/10"><Flag size={18} aria-hidden="true" /></span>
        <span className="min-w-0"><b className="block text-[14.5px] font-extrabold">{g.title}</b><small className="block text-xs font-bold opacity-80">{tr('goals.phase_page.body_tap_to_add_one', '{{body}} Tap to add one.', { body: g.body })}</small></span>
      </button>)}
    </div> : null}
    <PhaseTools phase={phase} ends={time.ends} state={tools} onDetails={() => setDetails({ editing: null })} onBudget={openBudget} onThreshold={openThreshold}
      onNotes={(notes) => { void edit((p) => { p.notes = notes }) }} />
  </div>

  return <GeneralWrapperStyled>
    <main data-phase-page="" className="mx-auto flex w-full max-w-[720px] flex-col pb-16 max-md:pb-0">
      {/* On a phone the photo runs wall to wall and stays put while the page is pulled up over it; the sheet runs to the bottom. */}
      <div className="relative -mx-6 -mt-6 max-md:-mb-[calc(1.5rem+5rem+env(safe-area-inset-bottom))] md:mx-0 md:mt-0">
        <PhaseHeader title={phase.title} when={whenLabel(time)} detail={[spanText(doc, phase), phase.place_label, livingLabel(phase.living)].filter(Boolean).join(' · ')}
          photoUrl={coverOf(phase, photos)?.url} onBack={() => router.push(mapHref)}
          credit={<PhotoCredit phase={phase} photos={photos} className="bottom-3 right-3" />}
          sheetClassName="max-md:min-h-[70dvh] max-md:pb-[calc(7rem+env(safe-area-inset-bottom))]"
          tabs={<PhaseTabs tabs={tabs} value={tab} onChange={setTab} />}
          menu={<DropdownMenu>
            <DropdownMenuTrigger asChild><button type="button" aria-label={tr('goals.phase_page.phase_options', 'Phase options')} className={cn(phaseHeaderFloat, 'w-[34px] justify-center')}><MoreHorizontal size={18} aria-hidden="true" /></button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {/* What the header shows, changed right here (PH-01). */}
              <DropdownMenuItem onSelect={() => setDetails({ editing: 'name' })}>{tr('goals.phase_page.rename', 'Rename')}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setDetails({ editing: null })}>{tr('plans.planning.details', 'Details')}</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild><Link href={mapHref}>{tr('goals.phase_page.add_a_phase_on_the', 'Add a phase on the map')}</Link></DropdownMenuItem>
              <DropdownMenuItem disabled={viewerUserId === undefined || uploading} onSelect={() => fileInput.current?.click()}>{phase.cover ? tr('goals.phase_page.change_your_photo', 'Change your photo') : tr('goals.phase_page.use_your_own_photo', 'Use your own photo')}</DropdownMenuItem>
              {phase.cover ? <DropdownMenuItem onSelect={() => { void edit((p) => { p.cover = null }) }}>{phase.place && photos?.[phase.place] ? tr('lit.phase_page.use_the_photo_of', 'Use the photo of ') + (phase.place_label || 'the place') : tr('goals.phase_page.remove_your_photo', 'Remove your photo')}</DropdownMenuItem> : null}
              {time.when === 'now' || time.when === 'done' ? null : <><DropdownMenuSeparator /><DropdownMenuItem className="text-destructive" onSelect={() => { void remove() }}>{tr('goals.phase_page.remove_this_phase', 'Remove this phase')}</DropdownMenuItem></>}
            </DropdownMenuContent>
          </DropdownMenu>}>
          <div role="tabpanel" id={`phase-tab-${tab}-panel`} aria-labelledby={`phase-tab-${tab}`} className="min-w-0">
            {tab === 'goals' ? goalsTab : tab === 'resources' ? <PhaseResources phaseId={phase.id} orgslug={orgslug} switchKey="res" /> : toolsTab}
          </div>
        </PhaseHeader>
      </div>
    </main>
    <input ref={fileInput} type="file" accept="image/*" className="hidden" aria-hidden="true" tabIndex={-1} onChange={(event) => {
      const file = event.target.files?.[0]
      event.target.value = ''
      if (file && token && viewerUserId !== undefined) void (async () => {
        setUploading(true)
        try {
          const asset = await uploadMediaAsset({ type: 'user', id: viewerUserId }, 'image', file, token, file.name)
          await edit((p) => { p.cover = { url: asset.url } })
        } catch { toast.error(tr('goals.phase_page.that_photo_couldn_t_be', 'That photo couldn’t be uploaded. Try a smaller image.')) } finally { setUploading(false) }
      })()
    }} />
    {ask.dialog}
    <PhaseDetails phase={phase} span={phase.undated ? '' : spanText(doc, phase)} open={!!details} editing={details?.editing ?? null} onEdit={(key) => setDetails({ editing: key })} onClose={() => setDetails(null)}
      editor={editorFor} onPhoto={() => fileInput.current?.click()} onDoneEditing={(key) => { if (key === 'doing' && actDraft.current) addActivity(actDraft.current); else closeEditor() }} />
    {est ? <EstimatesDialog open mode={est.mode} base={est.base} auto={est.auto} phase={byId(doc, phase.id) || phase} catalog={catalog} token={token}
      onApply={applyEstimates} onClose={(empty) => { if (!empty && !applied.current && est.mode === 'change' && !est.auto && est.base) setWaiting((w) => w ?? est.base); applied.current = false; setEst(null) }} /> : null}
  </GeneralWrapperStyled>
}

/** Where the jobs in a phase usually need more school than the phases before it have. */
function careerGaps(doc: LifeDoc, phase: Phase, careers: Career[]): { title: string; body: string; fix: (d: LifeDoc) => LifeDoc }[] {
  const when = whenOf(doc, phase)
  if (when === 'now' || when === 'done') return []
  const before = ancestors(doc, phase.id)
  const learned = (f: (lv?: string | null) => boolean) => before.some((x) => (x.activities || []).some((a) => a.kind === 'learning' && f(a.level)) || (x.activities || []).some((a) => a.apprentice))
  const out: { title: string; body: string; fix: (d: LifeDoc) => LifeDoc }[] = []
  const prev = parents(doc, phase)[0]
  for (const a of phase.activities || []) {
    const c = careers.find((x) => x.code === a.career)
    if (!c?.job_zone || a.apprentice || !prev) continue
    const name = c.title.split(/,| and /)[0].trim()
    const school = (title: string, level: string) => (d: LifeDoc) => addBetween(d, prev.id, phase.id, { title, activities: [{ kind: 'learning', level, schools: [] }], living: level === 'uni' ? 'dorm' : prev.living }).doc
    if (c.job_zone >= 4 && !learned((lv) => lv === 'uni' || lv === 'grad')) out.push({ title: `${name}s usually need a ${c.job_zone >= 5 ? 'graduate' : 'bachelor’s'} degree`, body: `Your way here goes from ${prev.title} straight to this job.`, fix: school(tr('lit.graph.college', 'College'), 'uni') })
    else if (c.job_zone === 3 && !learned((lv) => !!lv && !['middle', 'high'].includes(lv))) out.push({ title: `${name}s usually need training after high school`, body: 'A certificate, a 2-year degree or an apprenticeship.', fix: school(tr('lit.phase_page.training', 'Training'), 'trade') })
  }
  return out
}


/** When the phase is, for its header (PH-01): now with the time left, coming up, or done. */
function whenLabel(time: PhaseTime, today = new Date()): string {
  if (time.when === 'done') return tr('goals.routine_action.done', 'Done')
  if (time.when !== 'now') return time.when === 'next' ? tr('goals.phase_stack.up_next', 'Up next') : tr('goals.phase_stack.coming_up', 'Coming up')
  const [year, month] = time.ends.split('-').map(Number)
  const left = Math.max(1, (year * 12 + month) - (today.getFullYear() * 12 + today.getMonth() + 1) + 1)
  return left === 1 ? tr('goals.phase_page.now_one_month_left', 'Now · 1 month left') : tr('goals.phase_page.now_months_left', 'Now · {{count}} months left', { count: left })
}

/** The phase's name, edited in the header's change box. */
function NameField({ title, onDone }: { title: string; onDone: (title: string) => void }) {
  const [value, setValue] = React.useState(title)
  return <form className="flex min-w-0 gap-2" onSubmit={(event) => { event.preventDefault(); onDone(value) }}>
    <input autoFocus aria-label={tr('goals.phase_page.phase_name', 'Phase name')} value={value} maxLength={120} onChange={(event) => setValue(event.target.value)}
      className="h-10 w-full min-w-0 flex-1 rounded-xl border-2 border-border bg-background px-3 font-bold" />
    <Button type="submit" size="sm" variant="surface" className="shrink-0">{tr('goals.routine_action.done', 'Done')}</Button>
  </form>
}
