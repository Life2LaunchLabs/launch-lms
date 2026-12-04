'use client'
/* eslint-disable no-unused-vars -- parameter names in function types */

import React from 'react'
import { Briefcase, CalendarDays, ChevronLeft, ChevronRight, Eye, Home, MapPin, Search, Users, type LucideIcon } from 'lucide-react'
import { Button } from '@components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@components/ui/dialog'
import type { Phase } from '@services/life/life'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { activityText, householdLabel, livingLabel } from '../setup'
import { detailItems } from './areas'
import { sheetLook } from './PlanThisPhase'

/** What the details list opens: one of the phase's details, its name, or the facts about jobs and pay. */
export type DetailKey = 'name' | 'date' | 'place' | 'living' | 'household' | 'doing' | 'insights'

function Row({ icon: Icon, label, value, missing, onOpen }: { icon: LucideIcon; label: string; value: string; missing?: string; onOpen: () => void }) {
  return <li><button type="button" onClick={onOpen} className="flex w-full items-center gap-3 px-3.5 py-3 text-left hover:bg-raised">
    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted text-foreground" aria-hidden="true"><Icon size={18} /></span>
    <span className="grid min-w-0 flex-1">
      <span className="text-xs font-semibold text-muted-foreground">{label}</span>
      <span className={cn('text-[15px] font-extrabold leading-snug', missing ? 'text-[var(--org-primary-color)]' : 'text-foreground')}>{missing || value}</span>
    </span>
    {missing ? <span className="shrink-0 rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.04em] text-brand">{tr('plans.details.to_set_up', 'To set up')}</span>
      : <ChevronRight size={18} className="shrink-0 text-muted-foreground" aria-hidden="true" />}
  </button></li>
}

const group = 'divide-y divide-border overflow-hidden rounded-[18px] border border-border bg-card'

/**
 * The phase's details, changed from one place (PH-15): when, where, how they live, who they provide for and their
 * experiences (PH-16), then the facts about jobs and pay and the photo. Each says when it is still to set up; a
 * tap opens it right here, and changes go to the budget as they always have.
 */
export default function PhaseDetails({ phase, span, open, editing, onEdit, onClose, editor, onPhoto, onDoneEditing }: {
  phase: Phase
  span: string
  open: boolean
  editing: DetailKey | null
  onEdit: (key: DetailKey | null) => void
  onClose: () => void
  /** The editor for one detail, as the phase page builds it. */
  editor: (key: DetailKey) => React.ReactNode
  onPhoto: () => void
  /** Done under an editor: keeps what it holds (a half-made pick) before going back. */
  onDoneEditing: (key: DetailKey) => void
}) {
  const set = Object.fromEntries(detailItems(phase).map((item) => [item.key, item.done])) as Record<string, boolean>
  const doing = (phase.activities || []).map(activityText).filter(Boolean).join(', ')
  const heading = editing ? ({
    name: tr('goals.phase_page.phase_name', 'Phase name'), date: tr('goals.phase_page.when', 'When?'), place: tr('goals.phase_insights.where', 'Where'),
    living: tr('goals.phase_page.how_you_live', 'How you live'), household: tr('goals.phase_page.who_you_re_providing_for', 'Who you’re providing for'),
    doing: tr('plans.details.experiences', 'Experiences'), insights: tr('plans.details.jobs_and_pay', 'Jobs and pay here'),
  })[editing] : phase.title
  return <Dialog open={open} onOpenChange={(next) => { if (!next) onClose() }}>
    <DialogContent className={cn(sheetLook, 'max-w-[460px] gap-4')}>
      <div className="grid gap-0.5 pr-10">
        {editing ? <button type="button" onClick={() => onEdit(null)} className="-ml-1 inline-flex w-fit items-center gap-0.5 text-sm font-bold text-[var(--org-primary-color)]"><ChevronLeft size={16} aria-hidden="true" />{tr('plans.details.back', 'Details')}</button> : null}
        <DialogTitle className="text-2xl font-extrabold">{heading}</DialogTitle>
        <DialogDescription className={cn('font-semibold', editing && 'sr-only')}>{tr('plans.details.lead', 'Tap anything to change it. Your budget follows.')}</DialogDescription>
      </div>
      {editing ? <div className="grid gap-3">
        {editor(editing)}
        {editing === 'name' || editing === 'insights' ? null : <Button size="sm" variant="surface" className="w-fit" onClick={() => onDoneEditing(editing)}>{tr('goals.routine_action.done', 'Done')}</Button>}
      </div> : <>
        <ul className={group}>
          <Row icon={CalendarDays} label={tr('plans.details.when', 'When')} value={span} missing={set.date ? undefined : tr('plans.details.pick_when', 'Pick when it is')} onOpen={() => onEdit('date')} />
          <Row icon={MapPin} label={tr('plans.details.where', 'Where')} value={phase.place_label || ''} missing={set.place ? undefined : tr('plans.details.add_where', 'Add where you live')} onOpen={() => onEdit('place')} />
          <Row icon={Home} label={tr('goals.phase_page.how_you_live', 'How you live')} value={livingLabel(phase.living)} missing={set.living ? undefined : tr('plans.details.add_living', 'Add how you live')} onOpen={() => onEdit('living')} />
          <Row icon={Users} label={tr('goals.phase_page.who_you_re_providing_for', 'Who you’re providing for')} value={householdLabel(phase.household)} missing={set.household ? undefined : tr('plans.details.add_household', 'Say who you provide for')} onOpen={() => onEdit('household')} />
          <Row icon={Briefcase} label={tr('plans.details.experiences', 'Experiences')} value={doing} missing={set.doing ? undefined : tr('plans.details.add_experience', 'Add a job, school or project')} onOpen={() => onEdit('doing')} />
        </ul>
        <h3 className="px-0.5 pt-1 text-xs font-extrabold uppercase tracking-[0.06em] text-muted-foreground">{tr('plans.details.about', 'About this phase')}</h3>
        <ul className={group}>
          <Row icon={Search} label={tr('plans.details.jobs_and_pay', 'Jobs and pay here')} value={tr('plans.details.jobs_and_pay_line', 'What your picks usually earn and need')} onOpen={() => onEdit('insights')} />
          <Row icon={Eye} label={tr('plans.details.cover', 'Cover photo')} value={phase.cover ? tr('goals.phase_page.change_your_photo', 'Change your photo') : tr('goals.phase_page.use_your_own_photo', 'Use your own photo')} onOpen={onPhoto} />
        </ul>
      </>}
    </DialogContent>
  </Dialog>
}
