'use client'

/* eslint-disable no-unused-vars -- parameter names in function types */
import React from 'react'
import { X } from '@phosphor-icons/react'
import { Button } from '@components/ui/button'
import { Input } from '@components/ui/input'
import { Textarea } from '@components/ui/textarea'
import { Sheet } from '@components/Plans/threshold/ThresholdSheets'
import { LIVING } from '@components/Goals/phases/setup'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { fillLead } from './compareModel'

const MAX_VALUES = 6

/** The values the learner weighs their options by: their portfolio values to start from, and their own words. */
export function ValuesSheet({ open, values, mine, onClose, onSave }: {
  open: boolean
  values: string[]
  /** Values from the learner's portfolio, offered as a start. */
  mine: string[]
  onClose: () => void
  onSave: (values: string[]) => Promise<void>
}) {
  const [picked, setPicked] = React.useState<string[]>(values)
  const [typed, setTyped] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  React.useEffect(() => { if (open) { setPicked(values); setTyped('') } }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const has = (value: string) => picked.some((p) => p.toLowerCase() === value.toLowerCase())
  const add = (value: string) => { const text = value.trim(); if (text && !has(text) && picked.length < MAX_VALUES) setPicked([...picked, text]) }
  const offers = mine.filter((value) => !has(value))
  const save = async () => { setBusy(true); try { await onSave(typed.trim() && !has(typed) ? [...picked, typed.trim()].slice(0, MAX_VALUES) : picked) } finally { setBusy(false) } }
  return <Sheet open={open} onClose={onClose} title={tr('plans.compare.values_title', 'What matters to me')}
    lead={tr('plans.compare.values_lead', 'Pick up to {{count}}. You’ll rate how each option fits them.', { count: MAX_VALUES })}>
    {picked.length ? <ul className="flex flex-wrap gap-2">
      {picked.map((value) => <li key={value} className="flex items-center gap-1 rounded-2xl bg-muted py-1.5 pl-3 pr-1.5 text-sm font-semibold">{value}
        <button type="button" onClick={() => setPicked(picked.filter((p) => p !== value))} aria-label={tr('plans.compare.remove_value', 'Remove {{value}}', { value })} className="grid size-6 place-items-center rounded-full hover:bg-card focus-visible:outline-2 focus-visible:outline-brand"><X size={12} aria-hidden="true" /></button>
      </li>)}
    </ul> : null}
    {offers.length ? <div className="grid gap-1.5"><p className="text-xs font-bold text-muted-foreground">{tr('plans.compare.from_portfolio', 'From your portfolio')}</p>
      <div className="flex flex-wrap gap-2">{offers.map((value) => <button key={value} type="button" onClick={() => add(value)} disabled={picked.length >= MAX_VALUES}
        className="rounded-2xl border border-border px-3 py-1.5 text-sm font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40">+ {value}</button>)}</div>
    </div> : null}
    <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); add(typed); setTyped('') }}>
      <Input value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={60} placeholder={tr('plans.compare.value_placeholder', 'Family, freedom, helping people…')} aria-label={tr('plans.compare.add_value', 'Add a value')} />
      <Button type="submit" variant="outline" disabled={!typed.trim() || picked.length >= MAX_VALUES}>{tr('plans.compare.add', 'Add')}</Button>
    </form>
    <Button onClick={() => void save()} disabled={busy}>{tr('plans.compare.save', 'Save')}</Button>
  </Sheet>
}

/** The learner's own notes on one option, started from a prompt when they came from one (TR-21). */
export function NoteSheet({ open, option, note, prompt, choices, onPick, onClose, onSave }: {
  open: boolean
  option: string
  note: string
  prompt?: string | null
  /** From a prompt: the options the answer can go to, and the one picked. */
  choices?: { id: string; title: string; picked: boolean }[]
  onPick?: (id: string) => void
  onClose: () => void
  onSave: (text: string) => Promise<void>
}) {
  const [text, setText] = React.useState(note)
  const [busy, setBusy] = React.useState(false)
  React.useEffect(() => { if (open) setText(prompt ? `${note ? `${note}\n` : ''}${prompt} ` : note) }, [open, option]) // eslint-disable-line react-hooks/exhaustive-deps
  return <Sheet open={open} onClose={onClose} title={prompt || tr('plans.compare.notes_on', 'My notes on {{option}}', { option })} lead={prompt ? tr('plans.compare.notes_on', 'My notes on {{option}}', { option }) : undefined}>
    {choices && choices.length > 1 ? <div role="radiogroup" aria-label={tr('plans.compare.which_option', 'Which option')} className="flex flex-wrap gap-2">
      {choices.map((c) => <button key={c.id} type="button" role="radio" aria-checked={c.picked} onClick={() => onPick?.(c.id)}
        className={cn('rounded-2xl px-3 py-1.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-brand', c.picked ? 'bg-foreground text-background' : 'bg-muted')}>{c.title}</button>)}
    </div> : null}
    <Textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} rows={5} aria-label={tr('plans.compare.my_notes', 'My notes')} />
    <Button onClick={async () => { setBusy(true); try { await onSave(text) } finally { setBusy(false) } }} disabled={busy}>{tr('plans.compare.save', 'Save')}</Button>
  </Sheet>
}

/**
 * TR-22: fill in what an option is missing, from the comparison. Where they'd live is picked here and what it takes
 * to get in is typed here; both are saved for that option. The rest opens the option's phase page.
 */
export function FillSheet({ open, kind, option, isGap, current, livingNow, onClose, onSave }: {
  open: boolean
  kind: 'living' | 'getting_in'
  option: string
  /** Another option has this and this one doesn't (TR-22); only then does the lead say so. */
  isGap: boolean
  current: string
  /** Where the learner lives now, marked "same as now". */
  livingNow?: string | null
  onClose: () => void
  onSave: (value: string) => Promise<void>
}) {
  const [value, setValue] = React.useState(current)
  const [busy, setBusy] = React.useState(false)
  React.useEffect(() => { if (open) setValue(current) }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const lead = fillLead(option, isGap)
  const save = async () => { setBusy(true); try { await onSave(value) } finally { setBusy(false) } }
  return <Sheet open={open} onClose={onClose} title={kind === 'living' ? tr('plans.compare.gap.living', 'Where you’d live') : tr('plans.compare.gap.getting_in', 'What it takes to get in')} lead={lead}>
    {kind === 'living'
      ? <div role="radiogroup" aria-label={tr('plans.compare.gap.living', 'Where you’d live')} className="grid gap-2">
        {LIVING.map(([key, label]) => <button key={key} type="button" role="radio" aria-checked={value === key} onClick={() => setValue(key)}
          className={cn('flex items-center gap-3 rounded-2xl border px-4 py-3 text-left text-[15px] font-semibold focus-visible:outline-2 focus-visible:outline-brand', value === key ? 'border-brand bg-brand-soft' : 'border-border')}>
          <span className={cn('grid size-5 shrink-0 place-items-center rounded-full border-2', value === key ? 'border-brand bg-brand' : 'border-muted-foreground/50')}>{value === key ? <span className="size-2 rounded-full bg-white" /> : null}</span>
          {key === livingNow ? tr('plans.compare.same_as_now', '{{label}} (same as now)', { label }) : label}
        </button>)}
      </div>
      : <Textarea value={value} onChange={(e) => setValue(e.target.value)} maxLength={300} rows={3} placeholder={tr('plans.compare.getting_in_placeholder', 'Apply by March 1, a math test, an interview…')} aria-label={tr('plans.compare.gap.getting_in', 'What it takes to get in')} />}
    <p className="text-xs text-muted-foreground">{kind === 'living' ? tr('plans.compare.saved_to', 'It’s saved to {{option}} on your map.', { option }) : tr('plans.compare.saved_with', 'It’s saved with {{option}} in your comparison.', { option })}</p>
    <Button onClick={() => void save()} disabled={busy || !value.trim()}>{tr('plans.compare.save', 'Save')}</Button>
  </Sheet>
}
