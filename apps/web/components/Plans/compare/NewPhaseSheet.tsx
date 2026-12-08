'use client'

/* eslint-disable no-unused-vars -- parameter names in function types */
import React from 'react'
import { Button } from '@components/ui/button'
import { Input } from '@components/ui/input'
import { Sheet } from '@components/Plans/threshold/ThresholdSheets'
import { DetailRow } from '@components/Plans/threshold-parts'
import { activityText, KINDS, LIVING, livingLabel } from '@components/Goals/phases/setup'
import type { Activity, Phase } from '@services/life/life'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'

export interface NewPhaseChoice { title: string; activities: Activity[]; living: string | null; months: number }

const LENGTHS = [6, 12, 24, 36, 48]
const lengthText = (months: number) => months === 12 ? tr('plans.new_phase.one_year', '1 year') : months % 12 === 0 ? tr('plans.new_phase.years', '{{count}} years', { count: months / 12 }) : tr('plans.new_phase.months', '{{count}} months', { count: months })

type Field = 'activities' | 'living' | 'months'

/**
 * D-44 New next phase (TR-19): a copy of the phase it follows, so the learner taps only what will be different.
 * What changes shows struck through with the new value; the rest stays the same, budget included.
 */
export function NewPhaseSheet({ open, from, onClose, onAdd }: { open: boolean; from: Phase; onClose: () => void; onAdd: (choice: NewPhaseChoice) => Promise<void> }) {
  const start = (): NewPhaseChoice => ({ title: '', activities: structuredClone(from.activities || []), living: from.living ?? null, months: from.months || 12 })
  const [choice, setChoice] = React.useState<NewPhaseChoice>(start)
  const [editing, setEditing] = React.useState<Field | null>(null)
  const [busy, setBusy] = React.useState(false)
  React.useEffect(() => { if (open) { setChoice(start()); setEditing(null) } }, [open, from.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const none = tr('plans.new_phase.not_set', 'Not set')
  const doing = (acts: Activity[]) => activityText(acts[0]) || none
  const rows: { field: Field; label: string; current: string; next: string }[] = [
    { field: 'activities', label: tr('plans.new_phase.doing', 'School or work'), current: doing(from.activities || []), next: doing(choice.activities) },
    { field: 'living', label: tr('plans.new_phase.living', 'Where I live'), current: livingLabel(from.living) || none, next: livingLabel(choice.living) || none },
    { field: 'months', label: tr('plans.new_phase.how_long', 'How long'), current: lengthText(from.months || 12), next: lengthText(choice.months) },
  ]
  const changed = rows.filter((row) => row.next !== row.current)
  const same = rows.filter((row) => row.next === row.current)
  const pick = (field: Field, value: Partial<NewPhaseChoice>) => { setChoice((c) => ({ ...c, ...value })); setEditing(null) }
  const picker = (field: Field) => {
    const opts: [string, string, () => void][] = field === 'activities'
      ? [[ 'same', tr('plans.new_phase.same_as', 'Same as {{phase}}', { phase: from.title }), () => pick(field, { activities: structuredClone(from.activities || []) })],
        ...KINDS.map((k) => [k.key, k.title, () => pick(field, { activities: [{ kind: k.key }] })] as [string, string, () => void])]
      : field === 'living' ? LIVING.map(([key, label]) => [key, label, () => pick(field, { living: key })] as [string, string, () => void])
        : LENGTHS.map((m) => [String(m), lengthText(m), () => pick(field, { months: m })] as [string, string, () => void])
    return <div role="group" aria-label={rows.find((r) => r.field === field)?.label} className="grid gap-1.5 py-2">
      {opts.map(([key, label, onPick]) => <button key={key} type="button" onClick={onPick} className="rounded-xl bg-card px-3 py-2 text-left text-sm font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-brand">{label}</button>)}
    </div>
  }
  const group = (title: string, list: typeof rows) => list.length ? <div className="grid gap-1.5">
    <p className="text-sm font-bold">{title}</p>
    <div className="rounded-[18px] bg-muted px-3.5">{list.map((row) => <React.Fragment key={row.field}>
      <DetailRow label={row.label} current={row.current} next={row.next !== row.current ? row.next : null} onOpen={() => setEditing(editing === row.field ? null : row.field)} />
      {editing === row.field ? picker(row.field) : null}
    </React.Fragment>)}</div>
  </div> : null

  return <Sheet open={open} onClose={onClose} title={tr('plans.new_phase.title', 'New next phase')} lead={tr('plans.new_phase.lead', 'A copy of {{phase}}. Tap anything that will be different.', { phase: from.title })}>
    <label className="grid gap-1.5 text-sm font-bold">{tr('plans.new_phase.call_it', 'Call it')}
      <Input value={choice.title} onChange={(e) => setChoice((c) => ({ ...c, title: e.target.value }))} maxLength={80} placeholder={tr('plans.new_phase.name_placeholder', 'Trade school, a gap year…')} className="font-normal" />
    </label>
    <div className={cn('grid gap-4', !changed.length && 'gap-2')}>
      {changed.length ? group(tr('plans.new_phase.changing', 'What’s changing'), changed) : <p className="text-sm text-muted-foreground">{tr('plans.new_phase.nothing_changed', 'Nothing’s different yet. Tap a row to change it.')}</p>}
      {group(tr('plans.new_phase.same', 'Same as {{phase}}', { phase: from.title }), same)}
      <p className="text-xs text-muted-foreground">{tr('plans.new_phase.budget', 'The budget is copied too. Change it on the phase page after.')}</p>
    </div>
    <Button onClick={async () => { setBusy(true); try { await onAdd(choice) } finally { setBusy(false) } }} disabled={busy || !choice.title.trim()} className="h-12 rounded-full">{tr('plans.new_phase.add', 'Add to my map')}</Button>
  </Sheet>
}
