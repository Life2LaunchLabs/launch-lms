'use client'

import React from 'react'
import { Briefcase, CalendarDays, Camera, CheckSquare, FileText, Loader2, PenLine, Plus, Route, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@components/ui/button'
import { Input } from '@components/ui/input'
import { Textarea } from '@components/ui/textarea'
import { goalsApi } from '@services/goals/goals'
import type { Goal, Step, StepKindConfig, StepPart, StepPartKind } from '@services/goals/types'
import { STEP_ICONS, StepIconMark, guessStepIcon } from '../steps/stepIcons'
import { useGoalMutation } from '../useGoalActions'
import EditSheet from './EditSheet'

import { tr } from '@/lib/tr'

const KINDS = (): Array<{ kind: StepPartKind; label: string; line: string; placeholder: string; icon: React.ElementType }> => [
  { kind: 'file', label: tr('goals.own_step.file', 'File'), line: tr('goals.own_step.file_line', 'File · one or more'), placeholder: tr('goals.own_step.file_placeholder', 'What to add, like My resume'), icon: FileText },
  { kind: 'photo', label: tr('goals.own_step.photo', 'Photo'), line: tr('goals.own_step.photo_line', 'Photo · one or more'), placeholder: tr('goals.own_step.photo_placeholder', 'What to show, like Photos of the painting'), icon: Camera },
  { kind: 'text', label: tr('goals.own_step.text', 'Written answer'), line: tr('goals.own_step.text_line', 'Written answer'), placeholder: tr('goals.own_step.text_placeholder', 'A question to answer'), icon: PenLine },
  { kind: 'check', label: tr('goals.own_step.check', 'Checkbox'), line: tr('goals.own_step.check_line', 'Checkbox'), placeholder: tr('goals.own_step.check_placeholder', 'Something to tick off'), icon: CheckSquare },
  { kind: 'date', label: tr('goals.own_step.date', 'Due date'), line: tr('goals.own_step.date_line', 'Due date'), placeholder: '', icon: CalendarDays },
]

type Outcome = 'project' | 'experience'
const OUTCOMES = (): Array<{ kind: Outcome; label: string; line: string; icon: React.ElementType }> => [
  { kind: 'project', label: tr('goals.own_step.outcome_project', 'Project'), line: tr('goals.own_step.outcome_project_line', 'Project · you pick new or existing when you finish'), icon: Briefcase },
  { kind: 'experience', label: tr('goals.own_step.outcome_experience', 'Experience'), line: tr('goals.own_step.outcome_experience_line', 'Experience · you pick new or existing when you finish'), icon: Route },
]

const kindOf = (kind: StepPartKind) => KINDS().find((item) => item.kind === kind) || KINDS()[0]
const required = (part: StepPart) => part.required !== false
/** A part key the step doesn't use yet; answers are saved by it. */
const freeKey = (parts: StepPart[]) => {
  let n = parts.length + 1
  while (parts.some((part) => part.key === `part_${n}`)) n += 1
  return `part_${n}`
}

/** What the sheet sends: the step's title, icon (PN-21), parts (PN-13, PN-22), what it goes into when done (PN-30) and its own due date. */
export function ownStepInput(title: string, icon: string | null, description: string, parts: StepPart[], dueDate: string, base?: StepKindConfig, outcome: Outcome | null = base?.outcome?.kind || null) {
  const kept = parts.map((part) => ({ ...part, label: part.label.trim() }))
  return {
    title: title.trim(), description: description.trim(),
    config: { ...(base || { parts: [] }), icon: icon || guessStepIcon(title), parts: kept, outcome: outcome ? { kind: outcome } : null },
    due_date: kept.some((part) => part.kind === 'date') && dueDate ? dueDate : null,
  }
}

/**
 * A learner's own step, new or theirs to change (PN-20): a title with its icon, then what it asks
 * for. With nothing added it asks for nothing and is ticked off from the path (PN-22).
 */
export default function OwnStepSheet({ goal, step, stageUuid, token, color, onClose }: { goal: Goal; step?: Step; stageUuid?: string | null; token?: string; color: string; onClose: () => void }) {
  const config = step?.config as StepKindConfig | undefined
  const [title, setTitle] = React.useState(step?.title || '')
  const [icon, setIcon] = React.useState<string | null>(config?.icon || null)
  const [description, setDescription] = React.useState(step?.description || '')
  const [details, setDetails] = React.useState(Boolean(step?.description))
  const [parts, setParts] = React.useState<StepPart[]>(config?.parts || [])
  const [dueDate, setDueDate] = React.useState(step?.due_date || '')
  const [picking, setPicking] = React.useState(false)
  const [outcome, setOutcome] = React.useState<Outcome | null>(config?.outcome?.kind || null)
  const [choosing, setChoosing] = React.useState(false)
  const { busy, run } = useGoalMutation(goal.goal_uuid)
  const shown = icon || guessStepIcon(title)
  const stage = goal.stages.find((item) => item.stage_uuid === (step ? step.stage_uuid : stageUuid))
  const hasDate = parts.some((part) => part.kind === 'date')
  const files = parts.some((part) => part.kind === 'file' || part.kind === 'photo')
  const add = (kind: StepPartKind) => setParts([...parts, { key: freeKey(parts), kind, label: '', required: true }])
  const update = (index: number, part: StepPart) => setParts(parts.map((item, at) => at === index ? part : item))

  const save = async () => {
    if (!title.trim()) return
    const input = ownStepInput(title, icon, description, parts, dueDate, config, outcome)
    try {
      if (step) await run(() => goalsApi.updateStep(goal.goal_uuid, step.step_uuid, input, token), tr('goals.own_step.saved', 'Step saved'))
      else await run(() => goalsApi.addStep(goal.goal_uuid, { type: 'step', ...input, stage_uuid: stageUuid ?? null }, token), tr('lit.goal_editing.step_added', 'Step added'))
      onClose()
    } catch { /* toast shown */ }
  }

  return <EditSheet open onOpenChange={(open) => { if (!open) onClose() }} color={color} title={step ? tr('goals.goal_editing.edit_step', 'Edit step') : tr('goals.own_step.new_step', 'New step')} description={stage ? tr('goals.own_step.in_stage', 'In {{title}}', { title: stage.title }) : undefined}
    footer={<><Button type="button" variant="ghost" disabled={busy} onClick={onClose}>{tr('goals.goal_stages.cancel', 'Cancel')}</Button>
      <Button type="button" variant="plan" disabled={busy || !title.trim()} onClick={() => void save()}>{busy ? <Loader2 size={14} className="animate-spin" /> : step ? null : <Plus size={15} />}{step ? tr('goals.goal_stages.save', 'Save') : tr('goals.goal_editing.add_step', 'Add step')}</Button></>}>
    <form onSubmit={(event) => { event.preventDefault(); void save() }} className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => setPicking(!picking)} aria-expanded={picking} aria-label={tr('goals.own_step.change_icon', 'Change the icon')}
            className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[var(--plan-face)] text-[var(--plan-face-ink)] shadow-[0_3px_0_var(--plan-edge)] transition hover:brightness-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
            <StepIconMark icon={shown} size={22} strokeWidth={2.5} />
          </button>
          <Input autoFocus value={title} maxLength={300} onChange={(event) => setTitle(event.target.value)} placeholder={tr('goals.own_step.title_placeholder', 'What will you do?')} aria-label={tr('goals.own_step.step_name', 'Step name')} className="h-12 text-base font-semibold" />
        </div>
        {picking ? <div role="radiogroup" aria-label={tr('goals.own_step.icon', 'Icon')} className="grid grid-cols-6 gap-1.5 rounded-2xl border bg-background p-2 sm:grid-cols-8">
          {STEP_ICONS.map((item) => {
            const Mark = item.icon
            return <button key={item.key} type="button" role="radio" aria-checked={shown === item.key} aria-label={item.label} title={item.label} onClick={() => { setIcon(item.key); setPicking(false) }}
              className={cn('grid aspect-square place-items-center rounded-xl transition hover:bg-muted', shown === item.key && 'bg-[color-mix(in_srgb,var(--plan-face)_18%,hsl(var(--card)))] text-[var(--plan-accent)] ring-2 ring-[var(--plan-face)]')}>
              <Mark size={18} aria-hidden="true" />
            </button>
          })}
        </div> : null}
        {details ? <Textarea value={description} rows={3} onChange={(event) => setDescription(event.target.value)} placeholder={tr('goals.own_step.details_placeholder', 'Anything to remember about it')} aria-label={tr('goals.own_step.details', 'Details')} />
          : <button type="button" onClick={() => setDetails(true)} className="self-start text-xs font-bold text-[var(--plan-accent)] hover:underline">{tr('goals.own_step.add_details', 'Add details')}</button>}
      </div>

      <section className="flex flex-col gap-2" aria-labelledby="own-step-finish">
        <h3 id="own-step-finish" className="text-xs font-extrabold uppercase tracking-wide text-muted-foreground">{tr('goals.own_step.to_finish_it', 'To finish it')}</h3>
        {!parts.length ? <p className="rounded-2xl border border-dashed px-3 py-2.5 text-sm text-muted-foreground">{tr('goals.own_step.nothing_asked', 'Nothing to add: you tick it off from the path.')}</p> : null}
        <ul className="flex flex-col gap-2">
          {parts.map((part, index) => {
            const kind = kindOf(part.kind)
            const Mark = kind.icon
            return <li key={part.key} className="flex items-center gap-3 rounded-2xl border bg-background p-2.5">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[color-mix(in_srgb,var(--plan-face)_14%,hsl(var(--card)))] text-[var(--plan-accent)]"><Mark size={16} aria-hidden="true" /></span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                {part.kind === 'date' ? <Input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} aria-label={tr('goals.own_step.due_date', 'Due date')} className="h-9" />
                  : <Input value={part.label} maxLength={300} onChange={(event) => update(index, { ...part, label: event.target.value })} placeholder={kind.placeholder} aria-label={tr('goals.step.part_name', 'Part {{value}}', { value: index + 1 })} className="h-9 border-0 bg-transparent px-0 font-bold shadow-none focus-visible:ring-0" />}
                <span className="text-xs text-muted-foreground">{kind.line}</span>
              </div>
              {part.kind !== 'date' ? <button type="button" aria-pressed={required(part)} onClick={() => update(index, { ...part, required: !required(part) })}
                className={cn('shrink-0 rounded-full px-2.5 py-1 text-xs font-bold transition', required(part) ? 'bg-[color-mix(in_srgb,var(--plan-face)_16%,hsl(var(--card)))] text-[var(--plan-accent)]' : 'bg-muted text-muted-foreground')}>
                {required(part) ? tr('goals.step.required', 'Required') : tr('goals.own_step.optional', 'Optional')}
              </button> : null}
              <button type="button" aria-label={tr('goals.own_step.remove_part', 'Remove {{label}}', { label: part.label || kind.label })} onClick={() => setParts(parts.filter((_, at) => at !== index))}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"><X size={15} /></button>
            </li>
          })}
        </ul>
      </section>

      <section className="flex flex-col gap-2" aria-labelledby="own-step-add">
        <h3 id="own-step-add" className="text-xs font-extrabold uppercase tracking-wide text-muted-foreground">{tr('goals.own_step.add_a_part', 'Add a part')}</h3>
        <div className="flex flex-wrap gap-2">
          {KINDS().filter((item) => item.kind !== 'date' || !hasDate).map((item) => <button key={item.kind} type="button" onClick={() => add(item.kind)}
            className="flex min-h-10 items-center gap-1.5 rounded-full border-2 border-border bg-card px-3.5 text-sm font-bold shadow-[0_2px_0_hsl(var(--edge))] transition hover:border-[var(--plan-face)]">
            <Plus size={14} aria-hidden="true" className="text-[var(--plan-accent)]" />{item.label}
          </button>)}
        </div>
      </section>

      <section className="flex flex-col gap-2" aria-labelledby="own-step-done">
        <h3 id="own-step-done" className="text-xs font-extrabold uppercase tracking-wide text-muted-foreground">{tr('goals.step.when_done', 'When it’s done')}</h3>
        {outcome ? (() => {
          const chosen = OUTCOMES().find((item) => item.kind === outcome) || OUTCOMES()[0]
          const Mark = chosen.icon
          return <div className="flex items-center gap-3 rounded-2xl border-2 border-[var(--plan-face)] bg-background p-2.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--plan-face)] text-[var(--plan-face-ink)]"><Mark size={16} aria-hidden="true" /></span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-sm font-bold">{tr('goals.own_step.add_to_portfolio', 'Add to my portfolio')}</span>
              <span className="text-xs text-muted-foreground">{chosen.line}</span>
            </div>
            <button type="button" aria-label={tr('goals.own_step.remove_outcome', 'Don’t add it to my portfolio')} onClick={() => setOutcome(null)}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"><X size={15} /></button>
          </div>
        })() : choosing ? <div role="group" aria-label={tr('goals.own_step.add_to_portfolio_as', 'Add to my portfolio as')} className="grid grid-cols-2 gap-2">
          {OUTCOMES().map((item) => {
            const Mark = item.icon
            return <button key={item.kind} type="button" onClick={() => { setOutcome(item.kind); setChoosing(false) }}
              className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-border bg-card px-3 text-sm font-bold shadow-[0_2px_0_hsl(var(--edge))] transition hover:border-[var(--plan-face)]">
              <Mark size={16} aria-hidden="true" className="text-[var(--plan-accent)]" />{item.label}
            </button>
          })}
        </div> : <button type="button" onClick={() => setChoosing(true)}
          className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-3 text-sm font-bold text-[var(--plan-accent)] transition hover:border-[var(--plan-face)]">
          <Plus size={15} aria-hidden="true" />{tr('goals.own_step.add_outcome', 'Add it to my portfolio')}
        </button>}
      </section>

      {files ? <p className="text-xs text-muted-foreground">{tr('goals.own_step.saved_to_uploads', 'Photos and files you add are saved to My uploads › {{title}}.', { title: goal.title })}</p> : null}
      <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
    </form>
  </EditSheet>
}
