'use client'

import React from 'react'
import { ArrowUpRight, Check, ListChecks, Plus, X } from 'lucide-react'
import { Checkbox } from '@components/ui/checkbox'
import { Input } from '@components/ui/input'
import { Label } from '@components/ui/label'
import { Textarea } from '@components/ui/textarea'
import { MicButton } from '@components/Accessibility/ReadAloud'
import type { KeptAnswer, Step, StepEntry, StepKindConfig, StepPart, StepPartKind, UploadSlot } from '@services/goals/types'
import type { ConfigPanelProps, StepCardProps, StepDefinition } from './registry'
import { CardNote, Feedback, FinishControls, StepIntro } from './shared'
import { useHandIn } from './handIn'
import { nameLink } from './linkName'
import { UploadSlotRow, inSentence } from './upload'
import { StepPortfolio, outcomeOf, sentLine, sentOf } from './StepPortfolio'
import { LookAtEditor, PartSettings } from './stepPartSettings'

import { tr } from '@/lib/tr'

// The one step kind (PN-10): a step asks for parts (files, photos, a written answer, a checkbox, a due date),
// each required or optional, and can be completed once every required part is saved (PN-13).

type Answers = Record<string, string>
type Checks = Record<string, boolean>

const answersOf = (step: Step<'step'>): Answers => ({ ...(step.submission?.answers || {}) })
const checksOf = (step: Step<'step'>): Checks => ({ ...(step.submission?.checks || {}) })
const words = (text: string) => text.trim() ? text.trim().split(/\s+/).length : 0
const parts = (config: StepKindConfig) => (config.parts || []).filter((part) => part && part.key)
const required = (part: StepPart) => part.required !== false
/** A part's name mid-sentence: "A photo from your visit" reads "Add a photo from your visit first". */
const midSentence = (label: string) => /^(A|An|The|Your) /.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : inSentence(label)

/** A file or photo part as an upload slot, so it hands in the same way an upload did. */
const asSlot = (part: StepPart): UploadSlot => ({
  key: part.key, label: part.label || (part.kind === 'photo' ? tr('goals.step.a_photo', 'A photo') : tr('goals.step.a_file', 'A file')),
  kinds: part.kind === 'photo' ? ['image'] : (part.accepts?.length ? part.accepts : ['document', 'image']), optional: !required(part),
})

const filesOf = (step: Step<'step'>, part: StepPart) => step.entries.filter((entry) => entry.slot === part.key && (entry.kind === 'file' || entry.kind === 'link'))

/** Mirrors the API (types/step.asks_for_something): false when the step has no part but a due date, so it's done from the path (PN-11). */
export const asksForSomething = (config: StepKindConfig) => parts(config).some((part) => part.kind !== 'date')

/** Mirrors the API (types/step.py): the word limit first, then the first required part not saved yet. */
export function stepBlocker(config: StepKindConfig, answers: Answers, checks: Checks, entries: StepEntry[]): string | null {
  for (const part of parts(config)) {
    if (part.kind === 'text' && part.max_words && words(answers[part.key] || '') > part.max_words) return tr('goals.step.keep_under', 'Keep {{label}} under {{count}} words', { label: part.label || 'your answer', count: part.max_words })
  }
  for (const part of parts(config)) {
    if (!required(part)) continue
    const label = part.label ? midSentence(part.label) : ''
    if ((part.kind === 'file' || part.kind === 'photo') && entries.filter((entry) => entry.slot === part.key && (entry.kind === 'file' || entry.kind === 'link')).length < (part.min || 1)) {
      return tr('goals.step.add_first', 'Add {{label}} first', { label: label || (part.kind === 'photo' ? 'a photo' : 'a file') })
    }
    if (part.kind === 'text' && !String(answers[part.key] || '').trim()) return tr('goals.step.add_first', 'Add {{label}} first', { label: label || 'your answer' })
    if (part.kind === 'check' && !checks[part.key]) return tr('goals.step.check_first', 'Check {{label}} first', { label: label || 'the checkbox' })
  }
  return null
}

/** What the learner saved on the step before it moved to one step kind (PB-42): shown as it was, never edited. */
function KeptFromBefore({ step }: { step: Step }) {
  const kept = step.submission?.kept as KeptAnswer | undefined
  const kept_entries = step.entries.filter((entry) => keptEntry(step, entry))
  if (!kept && !kept_entries.length) return null
  const lines: string[] = []
  const walk = (value: unknown) => {
    if (typeof value === 'string' && value.trim()) lines.push(value.trim())
    else if (Array.isArray(value)) value.forEach(walk)
    else if (value && typeof value === 'object') Object.values(value as Record<string, unknown>).forEach(walk)
  }
  if (kept) { walk(kept.submission); if (kept.answer?.trim()) lines.push(kept.answer.trim()) }
  return <div className="flex flex-col gap-1.5 rounded-xl border bg-muted/40 px-3 py-2">
    <p className="text-xs font-extrabold text-muted-foreground">{tr('goals.step.saved_before', 'Saved before this step changed')}</p>
    {[...new Set(lines)].map((line, index) => <p key={index} className="whitespace-pre-wrap text-sm leading-6 text-foreground/80">{line}</p>)}
    {kept_entries.length ? <ul className="flex flex-col gap-1">
      {kept_entries.map((entry) => <li key={entry.entry_uuid} className="text-sm text-foreground/80">{entry.url ? <a href={entry.url} target="_blank" rel="noreferrer" className="font-semibold text-[var(--plan-accent)] hover:underline">{entry.title || entry.url}</a> : entry.title || entry.note}</li>)}
    </ul> : null}
  </div>
}

/** Mirrors entries.kept_from_move: an entry on a step of today's kind that none of its file or photo parts holds. */
function keptEntry(step: Step, entry: StepEntry): boolean {
  if (step.type === 'complete') return true
  if (step.type !== 'step') return false
  // Opens of the things to look at (PB-08) show as Opened marks, not as something kept.
  if (entry.kind === 'resource') return false
  if (entry.kind !== 'file' && entry.kind !== 'link') return true
  return !parts(step.config as StepKindConfig).some((part) => (part.kind === 'file' || part.kind === 'photo') && part.key === entry.slot)
}

/**
 * Things to look at (PB-08): links and library resources, opened in a new tab. Opening one doesn't complete the step.
 * The learner's opens are kept, so staff see which ones they opened.
 */
function LookAt({ step, actions, staff }: Pick<StepCardProps<'step'>, 'step' | 'actions' | 'staff'>) {
  const items = step.reference?.look_at || []
  if (!items.length) return null
  const opened = (item: (typeof items)[number]) => {
    if (staff) return
    if (item.resource_uuid) void actions.visitResource?.(item.resource_uuid, { opened: true })
    else void actions.openLookAt?.(item.url)
  }
  return <div className="flex flex-col gap-1.5">
    <p className="text-xs font-extrabold text-muted-foreground">{tr('goals.step.look_at', 'Look at')}</p>
    <ul className="flex flex-col gap-1.5">
      {items.map((item, index) => <li key={index}>
        {item.url && !item.missing ? <a href={item.url} target="_blank" rel="noreferrer" onClick={() => opened(item)}
          className="flex items-center gap-2 rounded-xl border-[1.5px] bg-background px-3 py-2 text-sm font-bold hover:border-[var(--plan-face)]">
          <span className="min-w-0 flex-1 truncate">{item.title}</span>
          {item.opened ? <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-muted-foreground"><Check size={13} aria-hidden="true" />{tr('goals.step.opened', 'Opened')}</span> : null}
          <ArrowUpRight size={15} aria-hidden="true" className="shrink-0 text-muted-foreground" />
        </a> : <span className="block rounded-xl border bg-background px-3 py-2 text-sm text-muted-foreground">{item.title}</span>}
      </li>)}
    </ul>
  </div>
}

function StepRow({ step }: { step: Step<'step'> }) {
  const files = step.entries.filter((entry) => (entry.kind === 'file' || entry.kind === 'link') && !keptEntry(step, entry))
  const answer = Object.values(answersOf(step)).find((text) => text.trim())
  if (files.length) return <p className="mt-1 truncate text-xs font-semibold text-muted-foreground">{files.map((entry) => entry.title).filter(Boolean).slice(0, 3).join(' · ')}{files.length > 3 ? ` +${files.length - 3}` : ''}</p>
  return answer ? <p className="mt-1 line-clamp-2 text-sm text-foreground/75">{answer}</p> : null
}

function StepCard({ goal, step, actions, canWork, staff, token, viewerUserId, orgslug }: StepCardProps<'step'>) {
  const open = canWork && !step.locked && step.status !== 'completed' && step.status !== 'submitted'
  const adding = canWork && !staff && !step.locked && step.status !== 'excused'
  const savedAnswers = answersOf(step)
  const [answers, setAnswers] = React.useState<Answers>(savedAnswers)
  const [checks, setChecks] = React.useState<Checks>(checksOf(step))
  const savedKey = JSON.stringify([step.submission?.answers || {}, step.submission?.checks || {}])
  React.useEffect(() => { setAnswers(answersOf(step)); setChecks(checksOf(step)) }, [savedKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = parts(step.config).some((part) => part.kind === 'text' && (answers[part.key] || '') !== (savedAnswers[part.key] || ''))
  const save = (nextAnswers: Answers = answers, nextChecks: Checks = checks) => actions.saveSubmission({ submission: { answers: nextAnswers, checks: nextChecks } })

  const target = React.useRef<UploadSlot | null>(null)
  const [targetKey, setTargetKey] = React.useState<string | null>(null)
  const handIn = useHandIn({ token, viewerUserId, onUploaded: async (asset, file) => {
    const slot = target.current
    if (slot) await actions.addEntry({ kind: 'file', slot: slot.key, asset_uuid: asset.asset_uuid, url: asset.url, title: asset.title || asset.filename || file.name })
  } })
  const pick = (slot: UploadSlot, kind: 'image' | 'video' | 'document') => { target.current = slot; setTargetKey(slot.key); handIn.pick(kind) }
  const [linkSlot, setLinkSlot] = React.useState<UploadSlot | null>(null)
  const [link, setLink] = React.useState('')
  // Completing a step that names an outcome asks where it goes (PN-31).
  const [asking, setAsking] = React.useState(false)
  const finished = step.status === 'completed' || step.status === 'submitted'

  return <div className="flex flex-col gap-3">
    <StepIntro step={step} />
    <Feedback step={step} />
    <LookAt step={step} actions={actions} staff={staff} />
    {parts(step.config).filter((part) => part.kind !== 'date').map((part) => {
      if (part.kind === 'file' || part.kind === 'photo') {
        const slot = asSlot(part)
        const media = slot.kinds.filter((kind) => kind !== 'link') as Array<'image' | 'video' | 'document'>
        return <ul key={part.key} className="flex flex-col gap-2">
          <UploadSlotRow slot={slot} entries={filesOf(step, part)} open={open} adding={adding} busy={handIn.uploading && targetKey === slot.key}
            onChoose={() => media.length ? pick(slot, media[0]) : setLinkSlot(slot)} onPick={(kind) => pick(slot, kind as 'image' | 'video' | 'document')}
            onLink={() => setLinkSlot(slot)} onRemove={(entry) => actions.deleteEntry(entry.entry_uuid)} />
          {(part.min || 1) > 1 ? <CardNote>{tr('goals.step.at_least', 'At least {{count}}', { count: part.min })} · {filesOf(step, part).length}</CardNote> : null}
        </ul>
      }
      if (part.kind === 'text') {
        const text = answers[part.key] || ''
        const count = words(text)
        return <div key={part.key} className="flex flex-col gap-1.5">
          <Label htmlFor={`part-${step.step_uuid}-${part.key}`} className="text-sm font-bold">{part.label || tr('goals.step.your_answer', 'Your answer')}{required(part) ? '' : tr('goals.upload.optional', ' · optional')}</Label>
          {open ? <>
            <div className="relative">
              <Textarea id={`part-${step.step_uuid}-${part.key}`} value={text} rows={5} className="pr-14" placeholder={tr('goals.write.write_here_or_tap_the', 'Write here, or tap the mic and talk')}
                onChange={(event) => setAnswers({ ...answers, [part.key]: event.target.value })} onBlur={() => { if (dirty) void save() }} />
              <MicButton value={text} onChange={(value: string) => setAnswers({ ...answers, [part.key]: value })} className="absolute right-2 top-2" />
            </div>
            <CardNote>{count} {count === 1 ? 'word' : 'words'}{part.max_words ? ` of ${part.max_words}` : ''}{text !== (savedAnswers[part.key] || '') ? tr('goals.write.not_saved_yet', ' · not saved yet') : ''}</CardNote>
          </> : text ? <p className="whitespace-pre-wrap rounded-xl border bg-background p-3 text-sm leading-6">{text}</p> : <CardNote>{tr('goals.step.nothing_yet', 'Nothing yet')}</CardNote>}
        </div>
      }
      return <label key={part.key} className="flex items-center gap-2 rounded-xl border bg-background px-3 py-2.5 text-sm font-bold">
        <Checkbox checked={!!checks[part.key]} disabled={!open || actions.busy} onCheckedChange={(value) => { const next = { ...checks, [part.key]: value === true }; setChecks(next); void save(answers, next) }} />
        {part.label || tr('goals.step.done', 'Done')}{required(part) ? '' : tr('goals.upload.optional', ' · optional')}
      </label>
    })}
    {linkSlot ? <form className="flex gap-2" onSubmit={async (event) => {
      event.preventDefault()
      const url = link.trim()
      if (!url) return
      const name = /^https?:\/\//i.test(url) ? await nameLink(url, token) : null
      if (await actions.addEntry({ kind: 'link', slot: linkSlot.key, url, title: name?.title || url })) { setLink(''); setLinkSlot(null) }
    }}>
      <Input autoFocus value={link} onChange={(event) => setLink(event.target.value)} placeholder={tr('goals.upload.link_for_label', 'Link for {{label}}', { label: linkSlot.label })} />
      <button type="submit" className="rounded-xl border-2 px-3 text-xs font-bold">{tr('goals.upload.add', 'Add')}</button>
    </form> : null}
    <KeptFromBefore step={step} />
    <FinishControls step={step} actions={{ ...actions, setStatus: async (status, note) => {
      if (dirty) await save()
      const changed = await actions.setStatus(status, note)
      if (changed && status === 'completed' && canWork && !staff && outcomeOf(step) && !sentOf(step)) setAsking(true)
      return changed
    } }} canWork={canWork} staff={staff} blocker={stepBlocker(step.config, answers, checks, step.entries)} />
    {canWork && !staff && (finished || asking) ? <StepPortfolio goal={goal} step={step} token={token} orgslug={orgslug} viewerUserId={viewerUserId} asking={asking} onAsked={() => setAsking(false)} />
      : sentLine(step) ? <CardNote>{sentLine(step)}</CardNote> : null}
    {adding ? handIn.input : null}
  </div>
}

const PART_KINDS = (): Array<[StepPartKind, string]> => [
  ['file', tr('goals.step.kind_file', 'File')], ['photo', tr('goals.step.kind_photo', 'Photo')], ['text', tr('goals.step.kind_text', 'Written answer')],
  ['check', tr('goals.step.kind_check', 'Checkbox')], ['date', tr('goals.step.kind_date', 'Due date')],
]

/** The parts the step asks for, in order: what each is, its name and whether it's required. */
function StepConfigPanel({ config, onChange, orgId, token }: ConfigPanelProps<'step'>) {
  const list = config.parts || []
  const update = (index: number, part: StepPart) => onChange({ ...config, parts: list.map((item, at) => at === index ? part : item) })
  const hasDate = list.some((part) => part.kind === 'date')
  return <div className="flex flex-col gap-2">
    {config.moved ? <div className="rounded-xl border-l-4 border-[var(--plan-face)] bg-background px-3 py-2 text-sm">
      <p className="text-xs font-extrabold text-muted-foreground">{tr('goals.step.moved', 'This was a {{type}} step', { type: config.moved.from_type })}</p>
      {config.moved.changes.map((change, index) => <p key={index} className="text-foreground/80">{change}</p>)}
      <button type="button" onClick={() => onChange({ ...config, moved: null })} className="mt-1 text-xs font-bold text-[var(--plan-accent)]">{tr('goals.step.looks_right', 'Looks right')}</button>
    </div> : null}
    <Label>{tr('goals.step.parts', 'What it asks for')}</Label>
    {!list.length ? <CardNote>{tr('goals.step.no_parts', 'Nothing: the learner marks it done from the path.')}</CardNote> : null}
    <ul className="flex flex-col gap-2">
      {list.map((part, index) => <li key={part.key} className="flex flex-wrap items-center gap-2 rounded-xl border bg-background p-2">
        <select aria-label={tr('goals.step.part_kind', 'Kind')} value={part.kind} onChange={(event) => update(index, { ...part, kind: event.target.value as StepPartKind })} className="h-8 flex-1 rounded-lg border-2 border-border bg-background px-1.5 text-xs font-bold sm:flex-none">
          {PART_KINDS().filter(([kind]) => kind !== 'date' || !hasDate || part.kind === 'date').map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
        </select>
        <Input className="order-last h-8 w-full sm:order-none sm:w-auto sm:min-w-0 sm:flex-1" value={part.label} onChange={(event) => update(index, { ...part, label: event.target.value })} placeholder={tr('goals.step.part_label', 'What to call it')} aria-label={tr('goals.step.part_name', 'Part {{value}}', { value: index + 1 })} />
        {part.kind !== 'date' ? <label className="flex items-center gap-1.5 text-xs font-bold"><Checkbox checked={required(part)} onCheckedChange={(value) => update(index, { ...part, required: value === true })} />{tr('goals.step.required', 'Required')}</label> : null}
        <button type="button" aria-label={tr('goals.upload.remove_item_value', 'Remove item {{value}}', { value: index + 1 })} onClick={() => onChange({ ...config, parts: list.filter((_, at) => at !== index) })} className="p-1 text-muted-foreground hover:text-foreground"><X size={15} /></button>
        <PartSettings part={part} onChange={(next) => update(index, next)} />
      </li>)}
    </ul>
    <button type="button" onClick={() => onChange({ ...config, parts: [...list, { key: `part_${Date.now().toString(36)}`, kind: 'text', label: '', required: true }] })} className="flex items-center gap-1 self-start text-xs font-bold text-[var(--plan-accent)]"><Plus size={13} />{tr('goals.step.add_part', 'Add a part')}</button>
    {/* Things to look at (PB-08): links or library resources. Sending learners somewhere in the app is a Complete… step. */}
    <Label htmlFor="step-look-at" className="mt-1">{tr('goals.step.look_at', 'Look at')}</Label>
    <LookAtEditor id="step-look-at" value={config.look_at || []} onChange={(look_at) => onChange({ ...config, look_at })} orgId={orgId} token={token} />
    {/* What it goes into when it's done (PN-30): never whether it's new or existing; the learner picks that when they finish. */}
    <Label htmlFor="step-outcome" className="mt-1">{tr('goals.step.when_done', 'When it’s done')}</Label>
    <select id="step-outcome" value={config.outcome?.kind || ''} onChange={(event) => onChange({ ...config, outcome: event.target.value ? { kind: event.target.value as 'project' | 'experience' } : null })}
      className="h-9 rounded-lg border-2 border-border bg-background px-2 text-sm font-bold">
      <option value="">{tr('goals.step.outcome_none', 'Nothing more')}</option>
      <option value="project">{tr('goals.step.outcome_project', 'Add to my portfolio as a project')}</option>
      <option value="experience">{tr('goals.step.outcome_experience', 'Add to my portfolio as an experience')}</option>
    </select>
  </div>
}

export const step: StepDefinition<'step'> = {
  type: 'step',
  get label() { return tr('goals.step.step', 'Step') },
  color: '#1A86AE',
  get hint() { return tr('goals.step.hint', 'Something to do: files, photos, a written answer, a checkbox or a due date.') },
  get example() { return tr('goals.step.example', 'Visit a workplace and share what you learned') },
  icon: ListChecks,
  statusLine: (item) => {
    const asked = parts(item.config).filter((part) => required(part) && part.kind !== 'date')
    return asked.length > 1 && item.fraction > 0 && item.fraction < 1 ? `${Math.round(item.fraction * asked.length)} of ${asked.length} done` : null
  },
  RowResult: StepRow,
  CardBody: StepCard,
  ConfigPanel: StepConfigPanel,
  cleanConfig: (config) => ({ ...config, parts: parts(config).map((part) => ({ ...part, label: part.label.trim() })) }),
  configProblem: (config) => parts(config).filter((part) => part.kind === 'date').length > 1 ? tr('goals.step.one_date', 'A step has at most one due date') : null,
  defaultConfig: () => ({ parts: [] }),
}

export { KeptFromBefore }
