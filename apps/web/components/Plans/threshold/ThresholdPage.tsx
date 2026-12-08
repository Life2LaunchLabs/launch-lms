'use client'

import React from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { useRouter, useSearchParams } from 'next/navigation'
import { toast } from 'react-hot-toast'
import { ArrowLeft, DotsThreeVertical, Lightbulb } from '@phosphor-icons/react'
import { useLHSession } from '@components/Contexts/LHSessionContext'
import { useHub } from '@components/Hub/HubContext'
import { Skeleton } from '@components/ui/skeleton'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@components/ui/dropdown-menu'
import { LockedSections, SectionExplainer, THRESHOLD_SECTIONS, ThresholdExplainer, UnlockControl, sectionTitle, type ThresholdSection } from '@components/Plans/threshold-parts'
import { phaseTimes } from '@components/Goals/learner/phases'
import { normalize } from '@components/Goals/phases/graph'
import { detailItems } from '@components/Goals/phases/planning/areas'
import useStartGoal from '@components/Goals/learner/useStartGoal'
import { usePhaseSuggestions } from '@components/Goals/phases/PhaseSuggestions'
import { getUriWithOrg, routePaths } from '@services/config/config'
import { goalsApi, goalsUrl } from '@services/goals/goals'
import type { GoalSummary } from '@services/goals/types'
import { lifeApi, lifeUrl, type LifeDoc, type Phase } from '@services/life/life'
import { thresholdApi, thresholdKey, type Threshold } from '@services/life/thresholds'
import { tr } from '@/lib/tr'
import { allGoalsDone, changesText, goalIdeas, timeToGo, unlockLine } from './thresholdModel'
import { AnalysisSection, CommunicationSection, ExecutionSection, LookingBack, SynthesisSection, ValuingSection, type OptionView } from './ThresholdSections'
import { Celebration, CheckInSheet, CheckInView, GoalSheet, LookBackSheet, OptionSheet, QuestionSheet, type AttachChoice } from './ThresholdSheets'

type Sheet = { kind: 'checkin' } | { kind: 'checkin-view'; id: string } | { kind: 'question'; id: string | null } | { kind: 'goal' } | { kind: 'option'; id: string } | { kind: 'look-back' } | null
const EMPTY: GoalSummary[] = []
const month = (ym?: string | null) => (ym ? new Date(`${ym}-15T12:00:00`).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }) : '')

/**
 * The threshold out of a phase (PL-13): the phase being left and how long until the change, then the five sections
 * in order, each open once unlocked (TR-02 to TR-04). With ``of`` it is someone else's, read-only, when they share
 * their phases with this person (TR-18).
 */
export default function ThresholdPage({ orgslug, phaseId, of }: { orgslug: string; phaseId: string; of?: string }) {
  const session = useLHSession() as any
  const token: string | undefined = session?.data?.tokens?.access_token
  const router = useRouter()
  const params = useSearchParams()
  const hub = useHub()
  const readOnly = Boolean(of)
  const key = of ? lifeUrl(`/shared/${of}/thresholds/${phaseId}`) : thresholdKey(phaseId)
  const { data: t, error, mutate } = useSWR<Threshold>(token ? key : null, () => (of ? thresholdApi.shared(of, phaseId, token) : thresholdApi.get(phaseId, token)), { revalidateOnFocus: !of })
  const { data: plan } = useSWR(token ? lifeUrl(of ? `/shared/${of}` : '/plan') : null, () => (of ? lifeApi.shared(of, token) : lifeApi.get(token)), { revalidateOnFocus: false })
  const { data: goals = EMPTY } = useSWR<GoalSummary[]>(token && !of ? goalsUrl('?include_finished=true') : null, () => goalsApi.list(token), { revalidateOnFocus: true })
  const { startGoal } = useStartGoal(orgslug, token)
  const { data: suggestions } = usePhaseSuggestions(phaseId)
  const [sheet, setSheet] = React.useState<Sheet>(null)
  const [explain, setExplain] = React.useState<ThresholdSection | 'threshold' | null>(null)

  const raw: LifeDoc | null = (plan as any)?.plan?.document || null
  const doc = React.useMemo(() => (raw?.phases?.length ? normalize(raw) : null), [raw])
  const phase = doc?.phases.find((p) => p.id === phaseId) || null
  const ends = React.useMemo(() => phaseTimes(doc).find((x) => x.phase.id === phaseId)?.ends || null, [doc, phaseId])
  const changeMonth = React.useMemo(() => { if (!ends) return null; const [y, m] = ends.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}` }, [ends])
  const byId = (id: string | null | undefined) => doc?.phases.find((p) => p.id === id) || null

  const act = React.useCallback(async (fn: () => Promise<Threshold>): Promise<Threshold | null> => {
    try { const next = await fn(); await mutate(next, { revalidate: false }); return next }
    catch (e: any) { toast.error(e?.message || tr('plans.threshold.failed', 'That didn’t save. Try again.')); return null }
  }, [mutate])

  // TR-05: the threshold's own explainer opens by itself on the first visit; a section's, the first time it unlocks.
  const firstLook = React.useRef(false)
  React.useEffect(() => {
    if (!t || readOnly || firstLook.current) return
    firstLook.current = true
    if (!t.explained.includes('threshold')) setExplain('threshold')
  }, [t, readOnly])

  // TR-16: arriving with an urgent change opens straight at the section that fits.
  const at = params.get('at')
  const opened = React.useRef(false)
  React.useEffect(() => {
    if (!t || readOnly || opened.current || (at !== 'valuing' && at !== 'execution') || t.unlocked.includes(at)) return
    opened.current = true
    void act(() => thresholdApi.openAt(phaseId, at, token)).then((next) => { if (next && !next.explained.includes(at)) setExplain(at) })
  }, [t, at, act, phaseId, readOnly, token])


  const seen = (section: ThresholdSection | 'threshold') => { setExplain(null); if (!readOnly && t && !t.explained.includes(section)) void act(() => thresholdApi.explained(phaseId, section, token)) }
  // TR-15: one short prompt about the section's job; everything works without Coach.
  const coach = (section: ThresholdSection) => hub ? () => {
    const name = (phase?.title || '').toLowerCase()
    const jobs: Record<ThresholdSection, [string, string]> = {
      communication: ['Talk with them about how they feel about leaving this phase.', tr('plans.threshold.opener.communication', 'Leaving {{phase}} is a big change. How are you feeling about it today?', { phase: name })],
      analysis: ['Help them find questions to answer before they choose what comes next.', tr('plans.threshold.opener.analysis', 'What do you still need to find out before you choose what comes after {{phase}}? I can suggest a few questions.', { phase: name })],
      synthesis: ['Help them think through their options for the next phase.', tr('plans.threshold.opener.synthesis', 'Want to talk through your options for after {{phase}}?', { phase: name })],
      valuing: ['Help them work out what matters most to them in choosing.', tr('plans.threshold.opener.valuing', 'What matters most to you in what comes after {{phase}}?', { phase: name })],
      execution: ['Help them break their goals for the move into small steps.', tr('plans.threshold.opener.execution', 'Which goal for the move should we break into steps first?')],
    }
    hub.open({ starter: { context: `Their threshold out of the phase “${phase?.title || ''}”, section ${sectionTitle(section)}: ${jobs[section][0]}`, opener: jobs[section][1] } })
  } : undefined

  if (error) return <Shell><p className="text-muted-foreground">{of ? tr('plans.threshold.not_shared', 'This threshold isn’t shared with you.') : tr('plans.threshold.missing', 'That phase isn’t on your map anymore.')}</p></Shell>
  if (!t || !doc || !phase) return <Shell><Skeleton className="h-16 w-2/3" /><Skeleton className="h-28 w-full rounded-[20px]" /><Skeleton className="h-16 w-full rounded-[20px]" /></Shell>

  const options: OptionView[] = t.options.map((o) => {
    const p = byId(o.id) as Phase | null
    const answered = t.questions.find((q) => q.answer && p && q.text.toLowerCase().includes(p.title.toLowerCase()))
    return { id: o.id, title: o.title, rank: o.rank, setAside: o.set_aside, changes: p ? changesText(phase, p) : '', insight: answered?.answer || null }
  })
  const choice = options.find((o) => o.id === t.choice) || null
  const backup = options.find((o) => o.id === t.backup) || null
  const choicePhase = byId(t.choice)
  const summaries = new Map(goals.map((g) => [g.goal_uuid, g]))
  const thGoals = t.goals.map((g) => { const s = summaries.get(g.goal_uuid); return { goal_uuid: g.goal_uuid, title: s?.title || '', done: s?.progress.done || 0, total: s?.progress.total || 0, flagged: g.flagged } }).filter((g) => readOnly || g.title)
  const done = allGoalsDone(thGoals)
  const backHref = params.get('from') === 'map' ? routePaths.org.planMap(phaseId) : of ? routePaths.org.sharedPlan(of) : routePaths.org.phase(phaseId)
  const mapHref = getUriWithOrg(orgslug, routePaths.org.planMap(phaseId))
  const compareHref = getUriWithOrg(orgslug, `${routePaths.org.planMap(phaseId)}&compare=${encodeURIComponent(phaseId)}`)
  const furthest = THRESHOLD_SECTIONS.indexOf(t.section)
  const locked = THRESHOLD_SECTIONS.slice(furthest + 1)
  const unlock = !readOnly && t.next && t.can_unlock
    ? <UnlockControl section={t.next} line={unlockLine(t.next, t, choice?.title)} onUnlock={() => void act(() => thresholdApi.unlock(phaseId, t.next!, token)).then((next) => { if (next && !next.explained.includes(t.next!)) setExplain(t.next!) })} />
    : null
  const inThreshold = new Set(t.goals.map((g) => g.goal_uuid))
  const phaseGoals = goals.filter((g) => !inThreshold.has(g.goal_uuid) && g.status !== 'finished' && g.status !== 'archived' && (phase.goals || []).includes(g.goal_uuid)).map((g) => ({ goal_uuid: g.goal_uuid, title: g.title }))
  const attachable: AttachChoice[] = [
    ...[...(suggestions?.list?.items || []), ...(suggestions?.picks || [])].slice(0, 8).map((r: any) => ({ kind: 'resource' as const, key: r.resource_uuid, title: r.title })),
    ...t.options.flatMap((o) => (byId(o.id)?.activities || []).filter((a) => a.career && a.career_title).map((a) => ({ kind: 'insight' as const, key: `career:${a.career}`, title: tr('plans.threshold.career_facts', '{{job}}: pay and training', { job: a.career_title }) }))),
  ].filter((a, i, all) => all.findIndex((b) => b.key === a.key) === i)
  const question = sheet?.kind === 'question' && sheet.id ? t.questions.find((q) => q.id === sheet.id) || null : null
  const urgent = (['valuing', 'execution'] as const).filter((s) => !t.unlocked.includes(s))

  const sections: Record<ThresholdSection, React.ReactNode> = {
    communication: <CommunicationSection t={t} readOnly={readOnly} onExplain={() => setExplain('communication')} onCoach={coach('communication')} onCheckIn={() => setSheet({ kind: 'checkin' })} onOpenCheckIn={(id) => setSheet({ kind: 'checkin-view', id })} />,
    analysis: <AnalysisSection t={t} readOnly={readOnly} phaseTitle={phase.title} onExplain={() => setExplain('analysis')} onCoach={coach('analysis')}
      onAdd={() => setSheet({ kind: 'question', id: null })} onOpenQuestion={(id) => setSheet({ kind: 'question', id })}
      onFillPhase={(k) => router.push(getUriWithOrg(orgslug, k === 'budget' ? routePaths.org.phaseBudget(phaseId) : routePaths.org.phase(phaseId)))}
      onAddSuggested={(text) => void act(() => thresholdApi.addQuestion(phaseId, text, true, token))} />,
    synthesis: <SynthesisSection options={options} readOnly={readOnly} mapHref={mapHref} onExplain={() => setExplain('synthesis')} onCoach={coach('synthesis')} onOpenOption={(id) => setSheet({ kind: 'option', id })} />,
    valuing: <ValuingSection choice={choice} backup={backup} count={options.filter((o) => !o.setAside).length} readOnly={readOnly} compareHref={compareHref} onExplain={() => setExplain('valuing')} onCoach={coach('valuing')} />,
    execution: <ExecutionSection goals={thGoals} before={month(changeMonth)} readOnly={readOnly} onExplain={() => setExplain('execution')} onCoach={coach('execution')}
      waiting={choicePhase ? goals.filter((g) => (choicePhase.goals || []).includes(g.goal_uuid)).length : 0}
      toFill={choicePhase ? detailItems(choicePhase).filter((d) => !d.done).length : 0} choiceTitle={choice?.title}
      nextHref={choicePhase ? getUriWithOrg(orgslug, routePaths.org.phase(choicePhase.id)) : null}
      onAdd={() => setSheet({ kind: 'goal' })} onOpenGoal={(uuid) => router.push(getUriWithOrg(orgslug, routePaths.org.plan(uuid)))} />,
  }

  return <Shell>
    <div className="flex items-center justify-between">
      <Link href={getUriWithOrg(orgslug, backHref)} className="-ml-2 flex size-10 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-2 focus-visible:outline-brand" aria-label={tr('plans.threshold.back', 'Back')}><ArrowLeft size={22} /></Link>
      <div className="flex items-center gap-1">
        <button type="button" onClick={() => setExplain('threshold')} className="flex size-10 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-2 focus-visible:outline-brand" aria-label={tr('plans.threshold.what_is_threshold', 'What is a threshold?')}><Lightbulb size={22} /></button>
        {!readOnly && urgent.length ? <DropdownMenu>
          <DropdownMenuTrigger className="flex size-10 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-2 focus-visible:outline-brand" aria-label={tr('plans.threshold.in_a_hurry', 'In a hurry?')}><DotsThreeVertical size={22} weight="bold" /></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {urgent.includes('valuing') ? <DropdownMenuItem onSelect={() => void act(() => thresholdApi.openAt(phaseId, 'valuing', token)).then((n) => { if (n && !n.explained.includes('valuing')) setExplain('valuing') })}>{tr('plans.threshold.urgent_valuing', 'A decision is due soon: go to Valuing')}</DropdownMenuItem> : null}
            {urgent.includes('execution') ? <DropdownMenuItem onSelect={() => void act(() => thresholdApi.openAt(phaseId, 'execution', token)).then((n) => { if (n && !n.explained.includes('execution')) setExplain('execution') })}>{tr('plans.threshold.urgent_execution', 'The change already happened: go to Execution')}</DropdownMenuItem> : null}
          </DropdownMenuContent>
        </DropdownMenu> : null}
      </div>
    </div>
    <header className="flex items-center gap-3.5">
      <div className="grid min-w-0 flex-1 gap-0.5">
        <h1 className="text-2xl font-extrabold leading-tight">{tr('plans.threshold.leaving', 'Leaving {{phase}}', { phase: phase.title.toLowerCase() })}</h1>
        <p className="text-[13px] text-muted-foreground">{[month(changeMonth), timeToGo(changeMonth)].filter(Boolean).join(' · ')}</p>
        {done && choice ? <span className="mt-1 w-fit rounded-[10px] bg-good-soft px-2 py-[3px] text-[11px] font-bold text-good">{tr('plans.threshold.ready_for', 'Ready for {{title}}', { title: choice.title })}</span> : null}
      </div>
      <span className="size-16 shrink-0 rounded-2xl" style={phase.cover?.url ? { backgroundImage: `url(${phase.cover.url})`, backgroundSize: 'cover', backgroundPosition: 'center' } : { backgroundImage: 'linear-gradient(90deg,#4678c8,#5abeaa)' }} aria-hidden="true" />
    </header>
    {THRESHOLD_SECTIONS.filter((s) => t.unlocked.includes(s)).map((s) => <React.Fragment key={s}>{sections[s]}</React.Fragment>)}
    {unlock}
    <LockedSections sections={locked} />
    {t.celebrated ? <LookingBack text={t.look_back} readOnly={readOnly} onOpen={() => setSheet({ kind: 'look-back' })} /> : null}

    {explain === 'threshold' ? <ThresholdExplainer open onOpenChange={(open) => { if (!open) seen('threshold') }} />
      : explain ? <SectionExplainer section={explain} open onOpenChange={(open) => { if (!open) seen(explain) }} /> : null}
    {!readOnly ? <>
      <CheckInSheet open={sheet?.kind === 'checkin'} onClose={() => setSheet(null)} onSave={async (mood, note) => { if (await act(() => thresholdApi.checkIn(phaseId, mood, note, token))) setSheet(null) }} />
      <QuestionSheet open={sheet?.kind === 'question'} question={question} attachable={attachable} onClose={() => setSheet(null)}
        onSave={async (text, answer, attached) => {
          const next = question
            ? await act(() => thresholdApi.answer(phaseId, question.id, { text, answer, attached, detach: !attached }, token))
            : await act(async () => {
              const added = await thresholdApi.addQuestion(phaseId, text, false, token)
              const made = added.questions.find((q) => q.text === text)
              return made && (answer || attached) ? thresholdApi.answer(phaseId, made.id, { answer, attached: attached || undefined }, token) : added
            })
          if (next) setSheet(null)
        }}
        onRemove={question ? async () => { if (await act(() => thresholdApi.removeQuestion(phaseId, question.id, token))) setSheet(null) } : undefined} />
      <GoalSheet open={sheet?.kind === 'goal'} onClose={() => setSheet(null)} ideas={choicePhase ? goalIdeas(phase, choicePhase).filter((idea) => !goals.some((g) => g.title === idea)) : []} phaseGoals={phaseGoals}
        onIdea={async (title) => {
          const goal = await goalsApi.create({ title }, token)
          await lifeApi.placeGoal(goal.goal_uuid, phaseId, token).catch(() => undefined)
          if (await act(() => thresholdApi.addGoal(phaseId, goal.goal_uuid, t.choice, token))) setSheet(null)
        }}
        onPick={async (uuid) => { if (await act(() => thresholdApi.addGoal(phaseId, uuid, null, token))) setSheet(null) }}
        onOwn={() => void startGoal(phaseId)} />
      <OptionSheet option={sheet?.kind === 'option' ? options.find((o) => o.id === sheet.id) || null : null} onClose={() => setSheet(null)} mapHref={mapHref}
        onSetAside={async (reason) => { if (sheet?.kind === 'option' && await act(() => thresholdApi.setAside(phaseId, sheet.id, reason, token))) setSheet(null) }} />
      <LookBackSheet open={sheet?.kind === 'look-back'} text={t.look_back} onClose={() => setSheet(null)} onSave={async (text) => { if (await act(() => thresholdApi.lookBack(phaseId, { look_back: text }, token))) setSheet(null) }} />
      <Celebration open={done && !t.celebrated} phaseTitle={phase.title} next={choice ? [tr('plans.threshold.next_is', 'Next: {{title}}', { title: choice.title }), month(choicePhase?.starts || changeMonth)].filter(Boolean).join(' · ') : null}
        onDone={() => void act(() => thresholdApi.lookBack(phaseId, { celebrated: true }, token))} />
    </> : null}
    <CheckInView checkIn={sheet?.kind === 'checkin-view' ? t.check_ins.find((c) => c.id === sheet.id) || null : null} onClose={() => setSheet(null)} />
    {readOnly ? <p className="text-xs text-muted-foreground">{tr('plans.threshold.read_only', 'You can see this because they share their phases with you. Only they can change it.')}</p> : null}
    <span className="sr-only">{sectionTitle(t.section)}</span>
  </Shell>
}

/** Phone full width; desktop a 720 column (Threshold/Content). */
function Shell({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto grid w-full max-w-[720px] gap-[26px] px-4 pb-28 pt-3 sm:pt-6">{children}</main>
}
