'use client'

import Link from 'next/link'
import { useState } from 'react'
import { CaretDown } from '@phosphor-icons/react'
import { Button } from '@components/ui/button'
import { useOrg } from '@components/Contexts/OrgContext'
import { getUriWithOrg, routePaths } from '@services/config/config'
import { addHubGoalDraft, dropHubGoalDraft, undoHubGoalDraft, type HubGoalDraft, type HubGoalDraftStage } from '@services/hub/goalDrafts'
import { CoachFollowUpChip } from '../library/CoachFollowUpChip'

import { tr } from '@/lib/tr'

type Props = {
  draft: HubGoalDraft
  orgId: number
  accessToken: string
  /** The latest draft in the chat: only it can be added, dropped or changed. */
  current: boolean
  disabled?: boolean
  // eslint-disable-next-line no-unused-vars
  onSay?: (content: string) => void
}

/** "3 steps", or "5 steps · 1 new" for a stage a change touched (CH-64). */
export function stageCount(stage: HubGoalDraftStage) {
  const steps = stage.steps.length === 1 ? tr('coach.goal_draft.one_step', '1 step') : tr('coach.goal_draft.steps', '{{count}} steps', { count: stage.steps.length })
  if (stage.new_stage) return tr('coach.goal_draft.steps_new_stage', '{{steps}} · new', { steps })
  return stage.new_steps ? tr('coach.goal_draft.steps_new', '{{steps}} · {{count}} new', { steps, count: stage.new_steps }) : steps
}

/** The button that adds the goal: to the learner's current phase when they have one (CH-63). */
export function addLabel(draft: HubGoalDraft) {
  return draft.phase ? tr('coach.goal_draft.add_to', 'Add to {{phase}}', { phase: draft.phase }) : tr('coach.goal_draft.add', 'Add as my goal')
}

/**
 * A goal Coach drafted with the learner (CH-62 to CH-64): its name, stages and step counts, with the steps one tap
 * away. Nothing is made until the learner adds it; Not now drops it. A changed draft marks what changed and offers Undo.
 */
export default function HubGoalDraftCard({ draft: initial, orgId, accessToken, current, disabled = false, onSay }: Props) {
  const org = useOrg() as { slug?: string } | null
  const [draft, setDraft] = useState(initial)
  const [open, setOpen] = useState<Set<number>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const live = draft.status === 'open' && current
  const stages = draft.stages || []

  const run = async (action: () => Promise<HubGoalDraft>) => {
    setBusy(true)
    setError('')
    try {
      setDraft(await action())
      setOpen(new Set())
    } catch {
      setError(tr('coach.goal_draft.failed', 'That didn’t go through. Try again.'))
    } finally {
      setBusy(false)
    }
  }
  const toggle = (index: number) => setOpen((now) => { const next = new Set(now); if (next.has(index)) next.delete(index); else next.add(index); return next })

  if (draft.status === 'replaced' || draft.status === 'undone' || (draft.status === 'open' && !current)) {
    return <p className="rounded-2xl border border-dashed border-border px-4 py-2.5 text-[13px] leading-[18px] text-muted-foreground" data-goal-draft="earlier">
      {draft.status === 'undone' ? tr('coach.goal_draft.undone', 'You undid this change to “{{title}}”.', { title: draft.title }) : tr('coach.goal_draft.earlier', 'An earlier draft of “{{title}}”.', { title: draft.title })}
    </p>
  }
  if (draft.status === 'dropped') {
    return <p className="rounded-2xl border border-dashed border-border px-4 py-2.5 text-[13px] leading-[18px] text-muted-foreground" data-goal-draft="dropped">
      {tr('coach.goal_draft.dropped', 'Not now. “{{title}}” wasn’t made.', { title: draft.title })}
    </p>
  }

  const heading = draft.status === 'added'
    ? tr('coach.goal_draft.added_heading', 'Your goal · added')
    : draft.changed ? tr('coach.goal_draft.changed_heading', 'New goal · draft, changed') : tr('coach.goal_draft.heading', 'New goal · draft')
  return <div className="space-y-2.5">
    <section aria-label={tr('coach.goal_draft.label', 'Goal draft: {{title}}', { title: draft.title })} data-goal-draft={draft.status}
      className="rounded-2xl border border-border bg-card px-4 py-3.5 shadow-sm">
      <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">{heading}</p>
      <h3 className="mt-1 text-[15px] font-bold leading-[22px] text-foreground [word-break:break-word]">{draft.title}</h3>
      <ol className="mt-2.5 space-y-1.5">
        {stages.map((stage, index) => <li key={`${index}:${stage.title}`}>
          <button type="button" aria-expanded={open.has(index)} onClick={() => toggle(index)}
            className={`flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${stage.changed ? 'bg-brand-soft text-brand-ink' : 'bg-muted text-foreground'}`}>
            <span className="min-w-0 flex-1 font-semibold [word-break:break-word]">{index + 1} · {stage.title}</span>
            <span className={`shrink-0 text-xs ${stage.changed ? 'font-semibold text-brand' : 'text-muted-foreground'}`}>{stageCount(stage)}</span>
            <CaretDown size={14} aria-hidden="true" className={`shrink-0 text-muted-foreground transition-transform ${open.has(index) ? 'rotate-180' : ''}`} />
          </button>
          {open.has(index) ? <ul className="mt-1 space-y-1 pb-1 pl-4 pr-2">
            {stage.steps.map((step, stepIndex) => <li key={`${stepIndex}:${step.title}`} className="flex gap-2 text-[13px] leading-[18px] text-foreground">
              <span aria-hidden="true" className="mt-[7px] size-1.5 shrink-0 rounded-full bg-muted-foreground/60" />
              <span className="[word-break:break-word]">{step.title}</span>
            </li>)}
          </ul> : null}
        </li>)}
      </ol>
      <p className="mt-2.5 text-xs leading-[18px] text-muted-foreground">
        {draft.status === 'added'
          ? tr('coach.goal_draft.added_note', 'It’s your own goal now. You can change any of it.')
          : draft.changed && draft.change_note ? tr('coach.goal_draft.changed_note', 'Changed: {{note}}.', { note: draft.change_note.replace(/\.$/, '') })
            : draft.phase ? tr('coach.goal_draft.goes_in', 'Goes in {{phase}} as your own goal. You can change any step after.', { phase: draft.phase })
              : tr('coach.goal_draft.goes_in_goals', 'Goes in your goals as your own goal. You can change any step after.')}
      </p>
      {error ? <p role="alert" className="mt-1.5 text-[13px] text-destructive">{error}</p> : null}
      {draft.status === 'added'
        ? draft.goal_uuid && org?.slug ? <Link href={getUriWithOrg(org.slug, routePaths.org.plan(draft.goal_uuid))} className="mt-2.5 inline-flex text-sm font-semibold text-brand hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">{tr('coach.goal_draft.open_goal', 'Open your goal')}</Link> : null
        : live ? <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" disabled={busy || disabled} onClick={() => void run(() => addHubGoalDraft(orgId, draft.draft_uuid, accessToken))}>{addLabel(draft)}</Button>
          <Button type="button" size="sm" variant="ghost" disabled={busy || disabled} onClick={() => void run(() => dropHubGoalDraft(orgId, draft.draft_uuid, accessToken))}>{tr('coach.goal_draft.not_now', 'Not now')}</Button>
        </div> : null}
    </section>
    {live && onSay ? <div className="flex flex-wrap gap-2" role="group" aria-label={tr('coach.follow_ups', 'Things you could say next')}>
      {draft.can_undo
        ? <CoachFollowUpChip label={tr('coach.goal_draft.undo', 'Undo that change')} disabled={busy || disabled} onClick={() => void run(() => undoHubGoalDraft(orgId, draft.draft_uuid, accessToken))} />
        : <CoachFollowUpChip label={tr('coach.goal_draft.show_steps', 'Show me the steps')} disabled={busy || disabled} onClick={() => setOpen(new Set(stages.map((_, index) => index)))} />}
      <CoachFollowUpChip label={draft.can_undo ? tr('coach.goal_draft.change_else', 'Change something else') : tr('coach.goal_draft.change', 'Change something')} disabled={busy || disabled}
        onClick={() => onSay(tr('coach.goal_draft.change_message', 'Can we change something?'))} />
    </div> : null}
  </div>
}
