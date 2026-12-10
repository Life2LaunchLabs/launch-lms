'use client'
/* eslint-disable no-unused-vars -- parameter names in function types */

import React from 'react'
import { Trash } from '@phosphor-icons/react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@components/ui/dialog'
import { Button } from '@components/ui/button'
import { BudgetTile, DetailsTile, NotesTile, ThresholdTile, ToolTiles } from '@components/Plans/phase-parts'
import { money, phaseOffset, type Projection } from '@components/LifePlan/model'
import type { LifeDoc, Phase, PhaseNote } from '@services/life/life'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { detailItems } from './planning/areas'
import { sheetLook } from './planning/sheetLook'

export interface ToolsState {
  details: { done: number; total: number }
  budget: { done: number; total: number; net: number | null; series: number[] }
  threshold: { done: number; total: number; chosen?: string | null }
  notes: PhaseNote[]
}

const MONTH = (ym?: string) => {
  if (!ym) return {}
  const [y, m] = ym.split('-').map(Number)
  return { month: new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'short' }), year: String(y) }
}

/** How far each tool is set up, from the phase, its budget's projection and its threshold (DEV-353). */
export function toolsState({ phase, line, lineHere, projection, threshold }: {
  phase: Phase
  line: LifeDoc
  lineHere: Phase
  projection: Projection | null
  threshold: { open: number; total: number; chosen?: string | null }
}): ToolsState {
  const items = detailItems(phase)
  const off = projection && lineHere.lines.length ? phaseOffset(line, phase.id) : 0
  const months = Math.max(1, lineHere.months)
  const series = projection && lineHere.lines.length ? projection.inn.slice(off, off + months).map((v, i) => v - (projection.out[off + i] || 0)) : []
  const net = series.length ? series.reduce((a, b) => a + b, 0) / series.length : null
  const inn = projection ? projection.inn.slice(off, off + months).some((v) => v >= 1) : false
  const out = projection ? projection.out.slice(off, off + months).some((v) => v >= 1) : false
  return {
    details: { done: items.filter((i) => i.done).length, total: items.length },
    budget: { done: [lineHere.lines.length > 0, !!series.length && inn, !!series.length && out].filter(Boolean).length, total: 3, net, series },
    threshold: { done: threshold.chosen ? threshold.total : threshold.open, total: threshold.total, chosen: threshold.chosen },
    notes: phase.notes || [],
  }
}

/** "1/4": how many of the four tools are set up, for the Tools tab card. */
export function toolsCount(state: ToolsState) {
  const done = [state.details.done === state.details.total, state.budget.done === state.budget.total, !!state.threshold.chosen, state.notes.length > 0].filter(Boolean).length
  return { done, total: 4 }
}

/**
 * The Tools tab (DEV-353): Details, Budget, Threshold and Notes as tiles, each its own little object with its own
 * progress. Details opens the details tray, Budget the budget, Threshold the threshold and Notes the phase's notes.
 */
export default function PhaseTools({ phase, ends, state, onDetails, onBudget, onThreshold, onNotes }: {
  phase: Phase
  /** When the phase ends, YYYY-MM. */
  ends?: string
  state: ToolsState
  onDetails: () => void
  onBudget: () => void
  onThreshold: () => void
  onNotes: (notes: PhaseNote[]) => void
}) {
  const [notesOpen, setNotesOpen] = React.useState(false)
  const { details, budget, threshold, notes } = state
  const left = details.total - details.done
  const when = phase.undated ? {} : MONTH(ends)
  const lower = phase.title.charAt(0).toLowerCase() + phase.title.slice(1)
  return <>
    <ToolTiles>
      <DetailsTile month={when.month} year={when.year} place={phase.place_label || undefined} progress={details} onOpen={onDetails}
        line={left ? tr('plans.tools.to_add', '{{count}} to add', { count: left }) : tr('plans.planning.all_set', 'All set')} />
      <BudgetTile net={budget.net === null ? undefined : money(budget.net, { sign: true })} series={budget.series} progress={budget} onOpen={onBudget}
        line={budget.done === budget.total ? tr('plans.tools.set', 'Set') : tr('plans.tools.steps', '{{done}} of {{total}}', { done: budget.done, total: budget.total })} />
      <ThresholdTile caption={tr('plans.tools.leaving', 'Leaving {{title}}', { title: lower })} progress={threshold} onOpen={onThreshold}
        line={threshold.chosen || (threshold.done > 1 ? tr('plans.tools.steps', '{{done}} of {{total}}', { done: threshold.done, total: threshold.total }) : tr('plans.tools.start_when_ready', 'Start when ready'))} />
      <NotesTile note={notes.at(-1)?.text} onOpen={() => setNotesOpen(true)}
        line={notes.length ? (notes.length === 1 ? tr('plans.tools.one_note', '1 note') : tr('plans.tools.notes', '{{count}} notes', { count: notes.length })) : tr('plans.tools.add_a_note', 'Add a note')} />
    </ToolTiles>
    <NotesSheet open={notesOpen} onClose={() => setNotesOpen(false)} title={phase.title} notes={notes} onChange={onNotes} />
  </>
}

/** The phase's notes, newest first, with a box to add one. */
function NotesSheet({ open, onClose, title, notes, onChange }: { open: boolean; onClose: () => void; title: string; notes: PhaseNote[]; onChange: (notes: PhaseNote[]) => void }) {
  const [text, setText] = React.useState('')
  const add = (event: React.FormEvent) => {
    event.preventDefault()
    const value = text.trim()
    if (!value) return
    const now = new Date()
    onChange([...notes, { id: `note_${now.getTime().toString(36)}`, text: value.slice(0, 500), at: now.toISOString().slice(0, 10) }])
    setText('')
  }
  return <Dialog open={open} onOpenChange={(v) => { if (!v) onClose() }}>
    <DialogContent className={cn(sheetLook, 'max-w-[460px] gap-4')}>
      <div className="grid gap-0.5 pr-10">
        <DialogTitle className="text-2xl font-extrabold">{tr('plans.planning.notes', 'Notes')}</DialogTitle>
        <DialogDescription className="font-semibold">{tr('plans.tools.notes_about', 'About {{title}}. Only you see them.', { title })}</DialogDescription>
      </div>
      <form onSubmit={add} className="grid gap-2">
        <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={500} rows={3} aria-label={tr('plans.tools.new_note', 'New note')} placeholder={tr('plans.tools.note_placeholder', 'Something to remember…')}
          className="w-full resize-none rounded-xl border-2 border-border bg-background px-3 py-2 text-[15px] font-medium" />
        <Button type="submit" variant="brand" size="sm" className="w-fit" disabled={!text.trim()}>{tr('plans.tools.add_note_button', 'Add note')}</Button>
      </form>
      {notes.length ? <ul className="grid gap-2">{[...notes].reverse().map((note) => <li key={note.id} className="flex items-start gap-2 rounded-xl bg-[#ffe27a] px-3 py-2.5 text-[#2b1d05]">
        <span className="min-w-0 flex-1 whitespace-pre-wrap break-words text-sm font-medium">{note.text}</span>
        <button type="button" aria-label={tr('plans.tools.remove_note', 'Remove note')} onClick={() => onChange(notes.filter((n) => n.id !== note.id))} className="grid size-7 shrink-0 place-items-center rounded-full hover:bg-black/10"><Trash size={16} aria-hidden="true" /></button>
      </li>)}</ul> : null}
    </DialogContent>
  </Dialog>
}
