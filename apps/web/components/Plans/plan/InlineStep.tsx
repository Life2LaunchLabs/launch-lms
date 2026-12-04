'use client'

import React from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { CalendarClock, ChevronDown, ChevronUp, Copy, Eye, GripVertical, Loader2, Lock, MoreVertical, Paperclip, Pencil, Play, Plus, Repeat2, Settings2, Target, Trash2 } from 'lucide-react'
import type { DraggableProvidedDragHandleProps } from '@hello-pangea/dnd'
import AfterSelect from '@components/Goals/edit/AfterSelect'
import MaterialsEditor from '@components/Goals/edit/MaterialsEditor'
import { newStepDraft, type StepDraft } from '@components/Goals/edit/StepEditor'
import { STEP_TYPE_ORDER, stepDefinition } from '@components/Goals/steps'
import { guessStepIcon, STEP_ICONS } from '@components/Goals/steps/stepIcons'
import { builderStepIcon, builderStepLine } from './stepLine'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from '@components/ui/dropdown-menu'
import { Switch } from '@components/ui/switch'
import StepRequirementLinks, { type RequirementFramework } from '@components/Plans/editor/StepRequirementLinks'
import { smallPrimaryClass } from '@components/Plans/shared/actions'
import { templatesApi } from '@services/goals/templates'
import type { ActivityConfig, StepKindConfig, StepTypeKey } from '@services/goals/types'
import { cn } from '@/lib/utils'
import PlanDialog from './PlanDialog'
import StepPreview from './StepPreview'
import { staffLine, timingLine } from './stepStaff'
import type { CoverSource } from '@components/Plans/shared/PlanCover'
import { plural } from './planVersions'
import { inOrgWords } from '@/lib/people'
import { followsChoice } from '@components/Goals/steps/completeWords'

/** A step open on the plan page: what's typed, kept here until it saves (a new step saves once it has a title). */
export type OpenStep = { key: string; draft: StepDraft; links: string[]; isNew: boolean; activityUuid: string }

type Props = {
  value: OpenStep
  onChange: (value: OpenStep) => void // eslint-disable-line no-unused-vars
  onClose: () => void
  onDuplicate: () => void
  onDelete: () => void
  onOpenActivity: () => void
  activityHref: string
  orgId: number
  token?: string
  templateUuid: string
  frameworks: RequirementFramework[]
  planLinked: Set<string>
  /** The steps it can wait on: those in its own stage or an earlier one (PB-15). */
  others: Array<{ id: string; title: string }>
  /** The plan, for the learner preview's header. */
  plan: CoverSource
  orgslug: string
  saving: boolean
  autoFocus: boolean
  dragHandle?: DraggableProvidedDragHandleProps | null
  /** Why it can't save yet, if it can't. */
  problem: string | null
  /** The length of the step's stage, which due weeks count within; set here when it has none. */
  stageWeeks: number | null
  onStageWeeks: (weeks: number | null) => void // eslint-disable-line no-unused-vars
}

const chipClass = 'inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border border-transparent px-2 text-[12.5px] font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground [&_svg]:size-[15px]'
const chipOn = 'border-brand/30 bg-brand-soft text-brand-ink hover:bg-brand-soft'

/** Grows a textarea to fit what's in it. */
function grow(element: HTMLTextAreaElement | null) {
  if (!element) return
  element.style.height = 'auto'
  element.style.height = `${element.scrollHeight}px`
}

/**
 * One step edited where it sits in the plan: title and type up top, the learner's instructions and
 * what the type needs in the body, and the rest as chips along the bottom. Enter on the title saves
 * and closes; Esc closes.
 */
export default function InlineStep({ value, onChange, onClose, onDuplicate, onDelete, onOpenActivity, activityHref, orgId, token, templateUuid, frameworks, planLinked, others, plan, orgslug, saving, autoFocus, dragHandle, problem, stageWeeks, onStageWeeks }: Props) {
  const { draft, links } = value
  const definition = stepDefinition(draft.type)
  const Icon = definition.icon
  const ConfigPanel = definition.ConfigPanel as React.ComponentType<any> | undefined
  const SettingsPanel = definition.SettingsPanel as React.ComponentType<any> | undefined
  const set = (patch: Partial<StepDraft>) => onChange({ ...value, draft: { ...draft, ...patch } })
  // A new step's mark follows its title until the builder picks one (PB-02).
  const picked = React.useRef(!value.isNew || Boolean((draft.config as StepKindConfig).icon))
  // A Complete… step's title follows what it asks for (PB-33) until the builder writes their own.
  const suggested = React.useRef<string | null>(null)
  const pendingTitle = React.useRef<string | null>(null)
  // `before` is the title the step's current choice would get, so a step reopened later still follows it.
  const suggestTitle = (title: string, before?: string) => {
    if (followsChoice(draft.title, suggested.current, before)) pendingTitle.current = title
  }
  const configChange = (config: StepDraft['config']) => {
    const title = pendingTitle.current
    pendingTitle.current = null
    if (title === null) return set({ config })
    suggested.current = title
    set({ config, title })
  }
  const titled = (title: string): Partial<StepDraft> => draft.type === 'step' && !picked.current ? { title, config: { ...(draft.config as StepKindConfig), icon: guessStepIcon(title) } } : { title }
  const [shown, setShown] = React.useState(() => ({ materials: !!draft.materials?.length, settings: false }))
  const [folds, setFolds] = React.useState({ staff: false, timing: false, counts: false })
  const toggle = (fold: keyof typeof folds) => setFolds((current) => ({ ...current, [fold]: !current[fold] }))
  const [waits, setWaits] = React.useState(() => Boolean(draft.after?.length))
  const [reqsOpen, setReqsOpen] = React.useState(false)
  const [preview, setPreview] = React.useState<'phone' | 'computer' | null>(null)
  const titleOf = (key: string) => others.find((other) => other.id === key)?.title || ''
  const instructions = React.useRef<HTMLTextAreaElement>(null)
  React.useLayoutEffect(() => grow(instructions.current), [draft.description])
  const reviewable = !definition.finishesItself && draft.completed_by === 'learner'
  const isActivity = draft.type === 'activity'
  const changeTypes = STEP_TYPE_ORDER.filter((type) => type !== draft.type && (type !== 'activity' || value.isNew))
  const changeType = (type: StepTypeKey) => onChange({ ...value, draft: { ...draft, type, config: stepDefinition(type).defaultConfig() as StepDraft['config'], review_required: stepDefinition(type).finishesItself ? false : draft.review_required } })

  return <div data-inline-step={value.key} className="rounded-2xl border-[1.5px] border-brand/50 bg-card shadow-[0_1px_2px_hsl(200_30%_10%/.06),0_12px_32px_hsl(200_30%_10%/.1)]"
    onKeyDown={(event) => { if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); onClose() } }}>
    <div className="grid grid-cols-[18px_40px_minmax(0,1fr)_auto] items-center gap-3 py-3 pl-2 pr-2">
      {dragHandle ? <span {...dragHandle} aria-hidden="true" className="grid place-items-center text-muted-foreground opacity-25"><GripVertical size={14} /></span> : <span aria-hidden="true" />}
      {draft.type === 'step' ? <IconPicker color={definition.color} icon={builderStepIcon(draft)} onPick={(icon) => { picked.current = true; set({ config: { ...(draft.config as StepKindConfig), icon } }) }} />
        : <span className="grid h-10 w-10 place-items-center rounded-xl text-white" style={{ background: definition.color }}><Icon size={20} aria-hidden="true" /></span>}
      <span className="min-w-0">
        <input value={draft.title} onChange={(event) => set(titled(event.target.value))} placeholder={`e.g. ${definition.example}`} aria-label="Step title" autoFocus={autoFocus}
          onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); onClose() } }}
          className="block w-full border-0 bg-transparent p-0 text-[15px] font-bold outline-none placeholder:font-semibold placeholder:text-muted-foreground/55" />
        <span className="mt-0.5 block truncate text-[12.5px] text-muted-foreground">{builderStepLine(draft)}{saving ? ' · Saving…' : ''}</span>
      </span>
      <span className="flex items-center">
      <button type="button" onClick={onClose} title="Close (Esc)" aria-label="Close step" className="grid h-9 w-9 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><ChevronUp size={18} /></button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><button type="button" aria-label="Step options" className="grid h-9 w-9 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><MoreVertical size={18} /></button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-[180px]">
          {isActivity ? null : <DropdownMenuItem onSelect={onDuplicate} disabled={!draft.title.trim()}><Copy />Duplicate</DropdownMenuItem>}
          {changeTypes.length ? <DropdownMenuSub>
            <DropdownMenuSubTrigger><Repeat2 className="mr-2 size-4" />Change type</DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="max-h-[320px] overflow-y-auto">
              {changeTypes.map((type) => { const other = stepDefinition(type); const OtherIcon = other.icon; return <DropdownMenuItem key={type} onSelect={() => changeType(type)}>
                <i className="grid h-5 w-5 place-items-center rounded-md text-white" style={{ background: other.color }}><OtherIcon size={12} /></i>{other.label}
              </DropdownMenuItem> })}
            </DropdownMenuSubContent>
          </DropdownMenuSub> : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={onDelete} className="text-red-600"><Trash2 />Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      </span>
    </div>

    <div className="flex flex-col gap-3.5 px-4 pb-3 sm:pl-[72px]">
      <textarea ref={instructions} rows={1} value={draft.description} onChange={(event) => set({ description: event.target.value })} placeholder={inOrgWords("Instructions for the learner (optional)")} aria-label={inOrgWords("Instructions for the learner")}
        className="w-full resize-none border-0 bg-transparent p-0 text-sm leading-relaxed outline-none placeholder:text-muted-foreground/60" />
      {isActivity ? <>
        {!value.activityUuid && ConfigPanel ? <ConfigPanel config={draft.config} onChange={(config: StepDraft['config']) => set({ config })} orgId={orgId} token={token} personal={false} /> : null}
        {(draft.config as { builtin?: string | null }).builtin ? null : <ActivityPages orgId={orgId} token={token} templateUuid={templateUuid} activityUuid={value.activityUuid} href={activityHref} onOpen={onOpenActivity} saving={saving} coach={Boolean((draft.config as { coach?: boolean | null }).coach)} />}
        {(draft.config as ActivityConfig).coach ? <CoachOutcome config={draft.config as ActivityConfig} onChange={(config) => set({ config: config as StepDraft['config'] })} /> : null}
      </>
        : ConfigPanel ? <ConfigPanel config={draft.config} onChange={configChange} orgId={orgId} token={token} personal={false} templateUuid={templateUuid} suggestTitle={suggestTitle} /> : null}
      {shown.materials ? <Section title="Materials" detail={inOrgWords("Files and links learners open")}>
        <MaterialsEditor id={`step-materials-${value.key}`} value={draft.materials || []} onChange={(materials) => set({ materials })} orgId={orgId} token={token} addLabel="Add a file or link" />
      </Section> : null}
      {SettingsPanel && shown.settings ? <Section title="Settings">
        <SettingsPanel config={draft.config} onChange={(config: StepDraft['config']) => set({ config })} orgId={orgId} token={token} personal={false} />
      </Section> : null}
      {problem ? <p role="status" className="text-xs font-semibold text-amber-700 dark:text-amber-400">{problem}</p> : null}
    </div>

    <div className="border-t border-border">
      <Fold id={`${value.key}-staff`} icon={<Lock />} title="For staff" detail="Learners never see this" summary={definition.finishesItself ? 'Finishes on its own' : staffLine(draft)} open={folds.staff} onToggle={() => toggle('staff')}>
        {definition.finishesItself ? null : <Field label="Who marks it done">
          <Segmented value={draft.completed_by} onChange={(person) => set({ completed_by: person, review_required: person === 'staff' ? false : draft.review_required })}
            options={[['learner', inOrgWords('The learner')], ['staff', 'Staff']]} />
        </Field>}
        {reviewable ? <label className="flex cursor-pointer items-center justify-between gap-3">
          <span><b className="block text-[13px]">Review before it counts</b><span className="text-xs text-muted-foreground">Staff approve it before it counts as done</span></span>
          <Switch checked={draft.review_required} onCheckedChange={(checked) => set({ review_required: checked })} aria-label="Review before it counts" />
        </label> : null}
        {draft.review_required || draft.completed_by === 'staff' ? <Field label="Notes for reviewers">
          <textarea rows={2} value={draft.reviewer_guidance} onChange={(event) => set({ reviewer_guidance: event.target.value })} placeholder="What a good one looks like" aria-label="Notes for reviewers" className={boxClass} />
        </Field> : null}
        <Field label="Staff guide">
          <textarea rows={3} value={draft.staff_guide || ''} onChange={(event) => set({ staff_guide: event.target.value })} placeholder="How to run this step: the lesson plan, timing, what to prepare" aria-label="Staff guide" className={boxClass} />
          <MaterialsEditor id={`step-staff-${value.key}`} value={draft.staff_materials || []} onChange={(staff_materials) => set({ staff_materials })} orgId={orgId} token={token} addLabel="Add a staff file or link" />
        </Field>
      </Fold>
      <Fold id={`${value.key}-timing`} icon={<CalendarClock />} title="Timing" summary={timingLine(draft, titleOf, stageWeeks)} open={folds.timing} onToggle={() => toggle('timing')}>
        <Field label="Opens">
          <Segmented value={waits ? 'after' : 'stage'} onChange={(mode) => { setWaits(mode === 'after'); if (mode === 'stage') set({ after: [] }) }}
            options={[['stage', 'With the stage'], ['after', 'After other steps']]} disabled={others.length ? [] : ['after']} />
          {waits ? <AfterSelect others={others} value={draft.after} onChange={(after) => set({ after })} />
            : others.length ? null : <span className="text-xs text-muted-foreground">No steps in this stage or an earlier one to wait on yet.</span>}
        </Field>
        <Field label="Due">
          <DueWeek week={draft.due_week ?? null} stageWeeks={stageWeeks} onWeek={(due_week) => set({ due_week })} onStageWeeks={onStageWeeks} />
        </Field>
      </Fold>
      {frameworks.length ? <Fold id={`${value.key}-counts`} icon={<Target />} title="Counts toward" summary={links.length ? plural(links.length, 'requirement') : 'No requirements'} open={folds.counts} onToggle={() => toggle('counts')}>
        <span className="text-xs text-muted-foreground">{links.length ? `${plural(links.length, 'requirement')} linked. Finishing this step counts toward ${links.length === 1 ? 'it' : 'them'}.` : 'Link this step to the requirements it covers.'}</span>
        <button type="button" className={cn(chipClass, 'self-start border-border')} onClick={() => setReqsOpen(true)}><Plus />Requirement</button>
      </Fold> : null}
    </div>

    <div className="flex flex-wrap items-center gap-0.5 border-t border-border px-2 py-1.5">
      {shown.materials ? null : <button type="button" className={chipClass} onClick={() => setShown((current) => ({ ...current, materials: true }))}><Paperclip />Materials</button>}
      {SettingsPanel ? <button type="button" className={cn(chipClass, shown.settings && chipOn)} onClick={() => setShown((current) => ({ ...current, settings: !current.settings }))}><Settings2 />Settings</button> : null}
      <button type="button" className={cn(chipClass, 'ml-auto')} onClick={() => setPreview('phone')}><Eye />Preview as learner</button>
    </div>

    <PlanDialog open={preview !== null} onOpenChange={(open) => { if (!open) setPreview(null) }} title="What learners see" size="md"
      footer={<><span className="mr-auto text-[13px] text-muted-foreground">This is the draft as a learner would get it. Nothing in it is saved for anyone.</span><button type="button" className={smallPrimaryClass + ' h-10 px-4 text-sm'} onClick={() => setPreview(null)}>Done</button></>}>
      <div className="flex flex-col items-center gap-4">
        <Segmented value={preview || 'phone'} onChange={setPreview} options={[['phone', 'Phone'], ['computer', 'Computer']]} />
        <StepPreview draft={draft} plan={plan} orgId={orgId} orgslug={orgslug} token={token} device={preview || 'phone'} />
      </div>
    </PlanDialog>
    <PlanDialog open={reqsOpen} onOpenChange={setReqsOpen} title="Requirements this step counts toward" size="md"
      footer={<><span className="mr-auto text-[13px] text-muted-foreground">{plural(links.length, 'requirement')} linked</span><button type="button" className={smallPrimaryClass + ' h-10 px-4 text-sm'} onClick={() => setReqsOpen(false)}>Done</button></>}>
      <StepRequirementLinks value={links} onChange={(next) => onChange({ ...value, links: next })} frameworks={frameworks} planLinked={planLinked} />
    </PlanDialog>
  </div>
}

/**
 * The due week, counted within the step's stage, which can't be later than the stage is long (PB-15). A stage with no
 * length gets one here too, since a due week needs it.
 */
function DueWeek({ week, stageWeeks, onWeek, onStageWeeks }: { week: number | null; stageWeeks: number | null; onWeek: (week: number | null) => void; onStageWeeks: (weeks: number | null) => void }) { // eslint-disable-line no-unused-vars
  const [length, setLength] = React.useState(stageWeeks ? String(stageWeeks) : '')
  React.useEffect(() => setLength(stageWeeks ? String(stageWeeks) : ''), [stageWeeks])
  const number = (text: string) => text ? Math.max(1, Math.round(Number(text)) || 1) : null
  const saveLength = () => { const weeks = number(length); if (weeks !== stageWeeks) onStageWeeks(weeks) }
  const field = 'h-8 w-14 rounded-lg border border-border bg-background px-1.5 text-center text-[13px] font-bold outline-none focus:border-brand'
  const late = Boolean(week && stageWeeks && week > stageWeeks)
  return <div className="flex flex-col gap-1">
    <span className="flex flex-wrap items-center gap-2 text-[13px] font-semibold text-muted-foreground">Week
      <input type="number" min={1} max={stageWeeks || undefined} value={week ?? ''} placeholder="–" aria-label="Due in week" onChange={(event) => onWeek(number(event.target.value))} className={field} />
      of<input type="number" min={1} value={length} placeholder="–" aria-label="Stage length in weeks" onChange={(event) => setLength(event.target.value)} onBlur={saveLength} onKeyDown={(event) => { if (event.key === 'Enter') saveLength() }} className={field} />weeks in this stage
    </span>
    {late ? <span role="status" className="text-xs font-semibold text-amber-700 dark:text-amber-400">The stage is {plural(stageWeeks!, 'week')} long, so this step can be due by week {stageWeeks} at the latest.</span> : null}
  </div>
}

/** A step's mark on its kind's colour; the builder can change it (PB-02). */
function IconPicker({ color, icon: Icon, onPick }: { color: string; icon: React.ElementType; onPick: (key: string) => void }) { // eslint-disable-line no-unused-vars
  return <DropdownMenu>
    <DropdownMenuTrigger asChild><button type="button" aria-label="Change the step's icon" title="Change the icon" className="grid h-10 w-10 place-items-center rounded-xl text-white ring-offset-2 hover:ring-2 hover:ring-brand/40 focus-visible:ring-2 focus-visible:ring-brand" style={{ background: color }}><Icon size={20} aria-hidden="true" /></button></DropdownMenuTrigger>
    <DropdownMenuContent align="start" className="grid w-[244px] grid-cols-6 gap-1 p-2">
      {STEP_ICONS.map((item) => { const Mark = item.icon; return <DropdownMenuItem key={item.key} onSelect={() => onPick(item.key)} title={item.label} aria-label={item.label} className="grid h-9 w-9 place-items-center p-0"><Mark size={17} /></DropdownMenuItem> })}
    </DropdownMenuContent>
  </DropdownMenu>
}

function Section({ title, detail, children }: { title: string; detail?: string; children: React.ReactNode }) {
  return <section className="flex flex-col gap-2">
    <span className="text-[11.5px] font-extrabold uppercase tracking-[.06em] text-muted-foreground">{title}{detail ? <span className="ml-1.5 font-semibold normal-case tracking-normal">· {detail}</span> : null}</span>
    {children}
  </section>
}

const boxClass = 'w-full rounded-[10px] border border-border bg-background px-2.5 py-2 text-[13px] outline-none focus:border-brand'

/** A group of a step's settings that folds to one line saying how it's set (PB-20). */
function Fold({ id, icon, title, detail, summary, open, onToggle, children }: { id: string; icon: React.ReactNode; title: string; detail?: string; summary: string; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return <section className="border-b border-border last:border-b-0">
    <button type="button" aria-expanded={open} aria-controls={id} onClick={onToggle} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-muted/50 sm:pl-[72px] [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-muted-foreground">
      {icon}
      <span className="min-w-0 flex-1">
        <b className="block text-[13px]">{title}{detail ? <span className="ml-1.5 text-xs font-semibold text-muted-foreground">· {detail}</span> : null}</b>
        <span className="block truncate text-xs text-muted-foreground">{summary}</span>
      </span>
      <ChevronDown className={cn('transition-transform', open && 'rotate-180')} aria-hidden="true" />
    </button>
    {open ? <div id={id} className="flex flex-col gap-3.5 px-4 pb-4 pt-1 sm:pl-[72px]">{children}</div> : null}
  </section>
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex flex-col gap-1.5"><span className="text-[13px] font-bold">{label}</span>{children}</div>
}

/** Two or three choices side by side, one picked. */
function Segmented<T extends string>({ value, onChange, options, disabled = [] }: { value: T; onChange: (value: T) => void; options: Array<[T, string]>; disabled?: T[] }) { // eslint-disable-line no-unused-vars
  return <div role="group" className="inline-flex flex-wrap gap-0.5 self-start rounded-xl bg-muted p-[3px]">
    {options.map(([option, label]) => <button key={option} type="button" aria-pressed={value === option} disabled={disabled.includes(option)} onClick={() => onChange(option)}
      className={cn('rounded-[9px] px-3 py-[7px] text-[13px] font-semibold disabled:opacity-50', value === option ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>{label}</button>)}
  </div>
}

type ActivityPage = { page_uuid: string; page_type?: string; title?: string; content?: unknown }

/** What a page mostly is, for its thumbnail: a video, a question, or reading. */
function pageKind(page: ActivityPage): 'video' | 'question' | 'text' {
  if (page.page_type === 'video') return 'video'
  return JSON.stringify(page.content || {}).includes('"type":"question"') ? 'question' : 'text'
}

/** What a coach activity's answers go into when it's finished, besides What I'm like (CH-16), like a plain step's (PN-30). */
export function CoachOutcome({ config, onChange }: { config: ActivityConfig; onChange: (config: ActivityConfig) => void }) { // eslint-disable-line no-unused-vars
  return <label className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
    <span className="text-[12.5px] font-semibold text-muted-foreground">When it’s done</span>
    <select value={config.outcome?.kind || ''} onChange={(event) => onChange({ ...config, outcome: event.target.value ? { kind: event.target.value as 'project' | 'experience' } : null })}
      aria-label="When it’s done" data-coach-outcome className="h-9 rounded-lg border-2 border-border bg-background px-2 text-sm font-bold">
      <option value="">Add the answers to What I’m like</option>
      <option value="project">Also add to the portfolio as a project</option>
      <option value="experience">Also add to the portfolio as an experience</option>
    </select>
  </label>
}

/** An activity step's pages as a strip, with Edit pages above it. A new activity opens the editor once it's saved. */
function ActivityPages({ orgId, token, templateUuid, activityUuid, href, onOpen, saving, coach }: { orgId: number; token?: string; templateUuid: string; activityUuid: string; href: string; onOpen: () => void; saving: boolean; coach: boolean }) {
  const { data, isLoading, error } = useSWR(activityUuid && token && !coach ? ['plan-activity-pages', orgId, templateUuid, activityUuid] : null, () => templatesApi.activity(orgId, templateUuid, activityUuid, token), { revalidateOnFocus: false })
  const pages: ActivityPage[] = data?.activity?.pages || []
  if (!activityUuid) return <div className="flex flex-wrap items-center gap-3 rounded-[14px] border border-dashed border-border px-3.5 py-3">
    <span className="min-w-0 flex-1 text-[13px] text-muted-foreground">{coach ? 'Write the script Coach runs, beat by beat. Back brings you here.' : 'Write its pages in the activity editor. Back brings you here.'}</span>
    <button type="button" className={smallPrimaryClass} onClick={onOpen} disabled={saving}>{saving ? <Loader2 className="animate-spin" /> : <Pencil />}Open the editor</button>
  </div>
  // A coach activity (CO-6) has a script of beats, not pages.
  if (coach) return <div className="flex flex-wrap items-center justify-between gap-3">
    <span className="text-[12.5px] font-semibold text-muted-foreground">Coach activity · a script Coach runs with the learner</span>
    <Link href={href} className={smallPrimaryClass}><Pencil />Edit script</Link>
  </div>
  return <div className="flex flex-col gap-2">
    <div className="flex items-center justify-between gap-3">
      <span className="text-[12.5px] font-semibold text-muted-foreground">{isLoading ? 'Loading pages…' : error ? 'Couldn’t load its pages' : pages.length ? plural(pages.length, 'page') : 'No pages yet'}</span>
      <Link href={href} className={smallPrimaryClass}><Pencil />Edit pages</Link>
    </div>
    {pages.length ? <Link href={href} aria-label="Edit pages" className="flex gap-2 overflow-x-auto pb-1">
      {pages.map((page, index) => { const kind = pageKind(page); return <span key={page.page_uuid || index} title={page.title || `Page ${index + 1}`}
        className="flex aspect-[16/10] w-[104px] shrink-0 flex-col justify-between rounded-[10px] border border-border bg-muted/60 p-2 transition-colors hover:border-brand">
        <span className={cn('grid h-6 w-6 place-items-center rounded-md text-[11px] font-black', kind === 'video' ? 'bg-foreground text-background' : kind === 'question' ? 'bg-brand text-white' : 'bg-card text-muted-foreground')}>
          {kind === 'video' ? <Play size={12} aria-hidden="true" /> : kind === 'question' ? '?' : 'Aa'}
        </span>
        <span className="truncate text-[11px] font-semibold text-muted-foreground">{index + 1}. {page.title || 'Untitled page'}</span>
      </span> })}
    </Link> : null}
  </div>
}

/** The step types in a row, shown where a step is being added. */
/** A fresh step of a type, ready to type into. */
export const freshStep = (key: string, type: StepTypeKey): OpenStep => ({ key, draft: newStepDraft(type), links: [], isNew: true, activityUuid: '' })

