'use client'

import React from 'react'
import useSWR, { useSWRConfig } from 'swr'
import toast from 'react-hot-toast'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { CalendarBlank, CaretRight, Check, DotsThree, Plus, X } from '@phosphor-icons/react'
import { CoachFace } from '@components/Hub/library/CoachFace'
import { PLAN_HEADER_BUTTON } from '@components/Plans/parts/PlanHeader'
import { PLAN_PALETTES, planPalette, planVars } from '@components/Goals/planColors'
import { GoalChatChip, useGoalChat } from '@components/Goals/chat/GoalChat'
import { goalsApi, goalUrl, isGoalsKey } from '@services/goals/goals'
import { swrFetcher } from '@services/utils/ts/requests'
import { useGoalEditing } from '@components/Goals/edit/GoalEditing'
import GoalShareDialog from '@components/Goals/share/GoalShareDialog'
import { useGoalMutation } from '@components/Goals/useGoalActions'
import { getUriWithOrg } from '@services/config/config'
import { goalLifecycleApi } from '@services/goals/lifecycle'
import { lifeApi, lifeUrl } from '@services/life/life'
import { can, type Goal } from '@services/goals/types'
import { shortDate } from '@components/Goals/path/stepText'
import { phaseOfGoal } from './phases'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'

/**
 * A learner's own goal in its plan header (New goal round 1, Henry 2026-12-08): the title is where the name goes,
 * Why it matters and By when are details on the header rather than steps, and one ⋯ holds the goal's options.
 */

/** Whether the header is the learner's own goal header: a personal goal whose details they can change. */
export const ownGoalHeader = (goal: Goal | null | undefined): goal is Goal => Boolean(goal && goal.ownership === 'personal' && can(goal, 'edit_plan_details'))

/** The title as a name field while the goal has no name: "Name your goal", saved on Enter or when it loses focus. */
export function GoalNameField({ goal, token }: { goal: Goal; token?: string }) {
  const [value, setValue] = React.useState('')
  const { run } = useGoalMutation(goal.goal_uuid)
  const saving = React.useRef(false)
  const save = async () => {
    const title = value.trim()
    if (!title || saving.current) return
    saving.current = true
    try { await run(() => goalsApi.update(goal.goal_uuid, { title }, token), undefined, true) } catch { saving.current = false }
  }
  return <input value={value} onChange={(event) => setValue(event.target.value)} onBlur={() => void save()} maxLength={200}
    // The page opens on the empty name, ready to type, as in the design's caret.
    autoFocus aria-label={tr('goals.own_goal.name_label', 'Goal name')} placeholder={tr('goals.own_goal.name_your_goal', 'Name your goal')}
    onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void save() } }}
    className="w-full min-w-0 bg-transparent text-center text-lg font-bold leading-[1.2] tracking-[-0.01em] text-inherit caret-current outline-none placeholder:text-current placeholder:opacity-60" />
}

const chip = 'inline-flex min-h-9 items-center gap-1.5 rounded-full bg-white/90 px-3.5 text-[13px] font-bold text-neutral-900 shadow-sm transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current'

/** Why it matters and By when: two optional chips under the title; a why once written shows on the header, a date on its chip. */
export function GoalDetailChips({ goal, token }: { goal: Goal; token?: string }) {
  const { run } = useGoalMutation(goal.goal_uuid)
  const [writing, setWriting] = React.useState(false)
  const [why, setWhy] = React.useState(goal.description || '')
  const dateInput = React.useRef<HTMLInputElement>(null)
  React.useEffect(() => { if (!writing) setWhy(goal.description || '') }, [goal.description, writing])
  const saveWhy = async () => {
    setWriting(false)
    const next = why.trim()
    if (next === (goal.description || '').trim()) return
    try { await run(() => goalsApi.update(goal.goal_uuid, { description: next }, token), undefined, true) } catch { setWhy(goal.description || '') }
  }
  const saveDate = (date: string) => void run(() => goalsApi.update(goal.goal_uuid, { target_date: date || null }, token), undefined, true).catch(() => undefined)
  const pickDate = () => {
    const input = dateInput.current
    if (!input) return
    try { input.showPicker() } catch { input.focus() }
  }
  const hasWhy = Boolean((goal.description || '').trim())
  return <div className="flex flex-col items-center gap-3">
    <div className="flex flex-wrap justify-center gap-2">
      {!hasWhy && !writing ? <button type="button" className={chip} onClick={() => setWriting(true)}><Plus size={15} weight="bold" aria-hidden="true" />{tr('goals.own_goal.why_it_matters', 'Why it matters')}</button> : null}
      <span className="relative">
        <button type="button" className={chip} onClick={pickDate} aria-label={goal.target_date ? tr('goals.own_goal.change_by_when', 'By when: {{date}}. Change it', { date: shortDate(goal.target_date) }) : undefined}>
          <CalendarBlank size={15} weight="bold" aria-hidden="true" />{goal.target_date ? tr('goals.own_goal.by_date', 'By {{date}}', { date: shortDate(goal.target_date) }) : tr('goals.own_goal.by_when', 'By when')}
        </button>
        <input ref={dateInput} type="date" tabIndex={-1} aria-hidden="true" value={goal.target_date || ''} onChange={(event) => saveDate(event.target.value)}
          className="pointer-events-none absolute inset-0 h-full w-full opacity-0" />
      </span>
    </div>
    {writing ? <label className="grid w-full max-w-[420px] gap-1 rounded-2xl bg-black/15 px-4 py-3 text-left">
      <span className="text-[11px] font-bold uppercase tracking-[0.11em] opacity-85">{tr('goals.own_goal.why_it_matters', 'Why it matters')}</span>
      <textarea autoFocus rows={2} value={why} maxLength={600} onChange={(event) => setWhy(event.target.value)} onBlur={() => void saveWhy()}
        onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); event.currentTarget.blur() } if (event.key === 'Escape') { setWhy(goal.description || ''); setWriting(false) } }}
        placeholder={tr('goals.own_goal.why_placeholder', 'Say it in your own words')} className="resize-none bg-transparent text-[15px] leading-5 text-inherit outline-none placeholder:text-current placeholder:opacity-60" />
    </label> : hasWhy ? <button type="button" onClick={() => setWriting(true)} aria-label={tr('goals.own_goal.edit_why', 'Why it matters: {{why}}. Change it', { why: goal.description })}
      className="flex w-full max-w-[420px] gap-3 rounded-2xl px-1 py-1 text-left transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-current">
      <span aria-hidden="true" className="w-[3px] shrink-0 rounded-full bg-current opacity-70" />
      <span className="grid min-w-0 gap-1">
        <span className="text-[11px] font-bold uppercase tracking-[0.11em] opacity-85">{tr('goals.own_goal.why_it_matters', 'Why it matters')}</span>
        <span className="line-clamp-3 text-[15px] leading-5">{goal.description}</span>
      </span>
    </button> : null}
  </div>
}

const row = 'flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2'

/** One row of Goal options: its name, a line under it and a caret. */
function Line({ title, detail, onClick, end, expanded }: { title: string; detail?: string; onClick: () => void; end?: React.ReactNode; expanded?: boolean }) {
  return <button type="button" onClick={onClick} aria-expanded={expanded} className={row}>
    {end}
    <span className="grid min-w-0 flex-1 gap-0.5"><span className="text-[17px] font-bold leading-6">{title}</span>{detail ? <span className="text-[13px] leading-[18px] text-muted-foreground">{detail}</span> : null}</span>
    <CaretRight size={18} aria-hidden="true" className={cn('shrink-0 text-muted-foreground transition-transform', expanded && 'rotate-90')} />
  </button>
}

/** The goal's one ⋯ on its header, opening Goal options: Share, Color, Add stages, Move to another phase, Delete. */
export function GoalOptionsButton({ goal, token, orgslug, color, setColor, onBack }: {
  goal: Goal; token?: string; orgslug: string; color: string
  // eslint-disable-next-line no-unused-vars
  setColor?: (color: string) => void
  onBack: () => void
}) {
  const [open, setOpen] = React.useState(false)
  const [shareOpen, setShareOpen] = React.useState(false)
  const [showing, setShowing] = React.useState<'color' | 'move' | null>(null)
  const editing = useGoalEditing()
  const { mutate } = useSWRConfig()
  React.useEffect(() => { setOpen(false); setShareOpen(false) }, [goal.goal_uuid])
  React.useEffect(() => { if (!open) setShowing(null) }, [open])
  const { data: lifePlan, mutate: refreshLife } = useSWR(token && open ? lifeUrl('/plan') : null, () => lifeApi.get(token))
  const phases = goal.status !== 'archived' ? lifePlan?.plan?.document.phases.filter((phase) => !phase.pass) || [] : []
  const inPhase = phases.length ? phaseOfGoal(lifePlan?.plan?.document, goal.goal_uuid) : null
  const finished = goal.status === 'finished' || goal.status === 'archived'
  const refresh = () => mutate((key) => isGoalsKey(key))
  const close = () => setOpen(false)
  const moveTo = async (phaseId: string) => {
    try { await refreshLife(lifeApi.placeGoal(goal.goal_uuid, phaseId, token), { revalidate: false }); close() } catch (error: any) { toast.error(error?.message || tr('goals.goal_header_actions.could_not_move_this_goal', 'Could not move this goal')) }
  }
  const reopen = async () => {
    try { await goalLifecycleApi.reopen(goal.goal_uuid, token); close(); await refresh() } catch (error: any) { toast.error(error?.message || tr('goals.goal_header_actions.could_not_reopen_this_goal', 'Could not reopen this goal')) }
  }
  const remove = async () => {
    if (!window.confirm(tr('goals.own_goal.delete_confirm', 'Delete “{{title}}” and its progress?', { title: goal.title }))) return
    try { await goalLifecycleApi.remove(goal.goal_uuid, token); close(); onBack(); await refresh() } catch (error: any) { toast.error(error?.message || tr('goals.goal_header_actions.could_not_delete_this_goal', 'Could not delete this goal')) }
  }
  const palette = planPalette(color)
  return <>
    <button type="button" onClick={() => setOpen(true)} aria-label={tr('goals.own_goal.goal_options', 'Goal options')} className={PLAN_HEADER_BUTTON}><DotsThree size={24} weight="bold" aria-hidden="true" /></button>
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[var(--z-modal)] bg-black/40 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content data-plan="" style={planVars(color)} aria-describedby={undefined}
          className="fixed inset-x-0 bottom-0 z-[var(--z-modal)] flex max-h-[88svh] flex-col overflow-y-auto rounded-t-[28px] bg-card px-3 pb-[calc(env(safe-area-inset-bottom)+1rem)] pt-4 shadow-2xl outline-none data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:max-h-[min(720px,calc(100dvh-4rem))] sm:w-[420px] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[28px] sm:pb-4 sm:data-[state=open]:slide-in-from-bottom-0 sm:data-[state=open]:zoom-in-95">
          <div className="flex items-center justify-between gap-3 px-3 pb-2">
            <DialogPrimitive.Title className="text-xl font-bold tracking-[-0.01em]">{tr('goals.own_goal.goal_options', 'Goal options')}</DialogPrimitive.Title>
            <DialogPrimitive.Close aria-label={tr('goals.plan_panel.close', 'Close')} className="grid h-10 w-10 place-items-center rounded-full bg-muted text-foreground transition hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-2"><X size={18} weight="bold" aria-hidden="true" /></DialogPrimitive.Close>
          </div>
          <div className="flex flex-col">
            {can(goal, 'manage_collaborators') || can(goal, 'request_collaborators') ? <Line title={tr('goals.own_goal.share', 'Share with someone')} detail={tr('goals.own_goal.share_detail', 'Let a friend, parent or counselor follow along')} onClick={() => { close(); setShareOpen(true) }} /> : null}
            {setColor ? <>
              <Line title={tr('goals.own_goal.color', 'Color')} detail={palette.label} expanded={showing === 'color'} onClick={() => setShowing(showing === 'color' ? null : 'color')}
                end={<span aria-hidden="true" className="size-7 shrink-0 rounded-full" style={{ background: palette.face }} />} />
              {showing === 'color' ? <div role="radiogroup" aria-label={tr('goals.own_goal.color', 'Color')} className="flex flex-wrap gap-2 px-3 pb-3 pl-[52px]">
                {PLAN_PALETTES.map((item) => <button key={item.key} type="button" role="radio" aria-checked={item.key === palette.key} aria-label={item.label} onClick={() => setColor(item.face)}
                  className="grid size-9 place-items-center rounded-full ring-offset-2 ring-offset-card transition aria-checked:ring-2 aria-checked:ring-foreground/60" style={{ background: item.face, color: item.faceInk }}>
                  {item.key === palette.key ? <Check size={16} weight="bold" aria-hidden="true" /> : null}
                </button>)}
              </div> : null}
            </> : null}
            {editing?.structure && goal.stages.length <= 1 ? <Line title={tr('goals.own_goal.add_stages', 'Add stages')} detail={tr('goals.own_goal.add_stages_detail', 'For bigger goals: group steps into stages, each with its own finish')} onClick={() => { close(); editing.open({ kind: 'add-stage' }) }} /> : null}
            {phases.length > 1 ? <>
              <Line title={tr('goals.own_goal.move', 'Move to another phase')} expanded={showing === 'move'} onClick={() => setShowing(showing === 'move' ? null : 'move')} />
              {showing === 'move' ? <ul className="grid gap-1 px-3 pb-3 pl-6">{phases.map((phase) => <li key={phase.id}>
                <button type="button" disabled={phase.id === inPhase} onClick={() => void moveTo(phase.id)} className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-[15px] font-semibold transition hover:bg-muted disabled:opacity-60">
                  {phase.title}{phase.id === inPhase ? <span className="text-xs font-bold text-muted-foreground">{tr('goals.own_goal.here_now', 'Here now')}</span> : null}
                </button>
              </li>)}</ul> : null}
            </> : null}
            {goal.status === 'finished' ? <a href={getUriWithOrg(orgslug, `/plans/${encodeURIComponent(goal.goal_uuid)}/story`)} className={cn(row, 'text-[17px] font-bold')}>{tr('goals.goal_stages.watch_your_story', 'Watch your story')}</a> : null}
            {finished && can(goal, 'edit_plan_details') ? <button type="button" onClick={() => void reopen()} className={cn(row, 'text-[17px] font-bold')}>{tr('goals.goal_header_actions.reopen_goal', 'Reopen goal')}</button> : null}
            {can(goal, 'delete_plan') ? <button type="button" onClick={() => void remove()} className={cn(row, 'text-[17px] font-bold text-red-600 dark:text-red-400')}>{tr('goals.goal_header_actions.delete_goal', 'Delete goal')}</button> : null}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
    <GoalShareDialog goal={goal} token={token} open={shareOpen} setOpen={setShareOpen} onLeft={onBack} />
  </>
}

/** Coach planning with the learner on this goal, with a way to end it (it sat with the chips this header replaces). */
export function CoachWorking({ onEnd }: { onEnd: () => void }) {
  return <p className="flex min-h-9 items-center gap-1.5 px-1 text-xs font-bold" title={tr('goals.goal_header_actions.coach_s_suggestions_show_on', 'Coach’s suggestions show on the goal; ones you haven’t reviewed stay after the session ends')}>
    {/* Coach's acorn face, like every other Coach line on the goal page (DEV-361). */}
    <span className="flex size-5 shrink-0 items-center justify-center" aria-hidden="true"><CoachFace emote="idle" size={20} className="animate-pulse motion-reduce:animate-none" /></span>{tr('goals.goal_header_actions.coach_is_working_with_you', 'Coach is working with you')}
    <button type="button" onClick={onEnd} aria-label={tr('goals.goal_header_actions.end_coach_s_session', 'End Coach’s session')} className="ml-1 grid h-7 w-7 place-items-center rounded-lg bg-muted hover:bg-raised"><X size={13} aria-hidden="true" /></button>
  </p>
}

/** The goal's Chat, under the header, once someone else follows the goal or it has messages: shared goals keep their chat in reach. */
export function OwnGoalChat({ goal, token }: { goal: Goal; token?: string }) {
  const chat = useGoalChat()
  const { data } = useSWR<{ collaborators: Array<{ is_subject: boolean }> }>(token ? goalUrl(goal.goal_uuid, '/people') : null, (url: string) => swrFetcher(url, token))
  const shared = (data?.collaborators || []).some((person) => !person.is_subject)
  if (!chat || !(shared || chat.chat.count)) return null
  return <div className="flex"><GoalChatChip className="flex min-h-9 items-center gap-2 rounded-full border border-border bg-card px-3 text-xs font-bold text-foreground transition hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" /></div>
}
