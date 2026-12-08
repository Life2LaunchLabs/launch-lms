'use client'
/* eslint-disable no-unused-vars -- parameter names in function types */

import React from 'react'
import { Check, Plus, X } from 'lucide-react'
import { Button } from '@components/ui/button'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { HOMES, HOUSEMATES, addPerson, homeKey, homeLabel, housemateLabel, myShareOf, othersShareOf, payers, type Residence } from '../residence'

const field = 'h-11 w-full rounded-xl border-2 border-border bg-background px-3 text-[15px] font-bold'
const label = 'text-sm font-bold text-muted-foreground'
const row = 'flex min-h-12 items-center gap-2 rounded-xl bg-muted px-3 py-1.5 font-bold'

/** A tick on a row: this person pays toward the bills. */
function PaysTick({ on, who, onChange }: { on: boolean; who: string; onChange: (on: boolean) => void }) {
  return <button type="button" role="checkbox" aria-checked={on} aria-label={tr('phases.residence.pays_label', '{{who}} pays bills', { who })} onClick={() => onChange(!on)}
    className={cn('inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-extrabold focus-visible:outline-2 focus-visible:outline-brand',
      on ? 'bg-[var(--org-primary-color)] text-[var(--org-on-primary-color)]' : 'bg-card text-muted-foreground shadow-[inset_0_0_0_1.5px_hsl(var(--border))]')}>
    <span className={cn('grid size-4 place-items-center rounded-[5px]', on ? 'bg-white/25' : 'shadow-[inset_0_0_0_1.5px_currentColor]')}>{on ? <Check size={12} strokeWidth={3} aria-hidden="true" /> : null}</span>
    {tr('phases.residence.pays', 'Pays bills')}
  </button>
}

/**
 * Where the learner lives in a phase, in one place: what the home is (a dropdown of bedrooms or a dorm) and the people
 * living there (none is on my own; kept loose on purpose: who they are to the learner, and a kid's age), with a tick
 * on everyone who pays toward the bills, the learner included. Payers split evenly; one slider sets the learner's own
 * share when it isn't even, and the others split the rest, so nobody has to make the numbers add up.
 */
export default function ResidencePicker({ value, onDone }: { value: Residence; onDone: (r: Residence) => void }) {
  const [r, setR] = React.useState<Residence>(value)
  const [adding, setAdding] = React.useState(false)
  const set = (next: Partial<Residence>) => setR((old) => ({ ...old, ...next }))
  const person = (i: number, next: Partial<Residence['people'][number]>) => r.people.map((x, j) => (j === i ? { ...x, ...next } : x))
  const others = r.people.filter((x) => x.pays).length
  const mine = myShareOf(r)
  return <div className="grid gap-5">
    <label className="grid gap-1.5"><span className={label}>{tr('phases.residence.home', 'Type of place')}</span>
      <select className={field} value={homeKey(r.home)} onChange={(e) => set({ home: HOMES.find((h) => h.key === e.target.value)?.home || null })}>
        <option value="">{tr('phases.residence.pick_home', 'Pick one')}</option>
        {HOMES.map((h) => <option key={h.key} value={h.key}>{homeLabel(h.home)}</option>)}
      </select>
    </label>

    <div className="grid gap-1.5">
      <span className={label}>{tr('phases.residence.who_lives_there', 'Who lives there')}</span>
      <ul className="grid gap-1.5">
        <li className={row}>
          <span className="flex-1">{r.people.length ? tr('phases.residence.me', 'Me') : tr('phases.residence.just_me', 'Just me')}</span>
          {r.people.length ? <PaysTick on={r.mePays} who={tr('phases.residence.me', 'Me')} onChange={(on) => set({ mePays: on, myShare: null })} /> : null}
        </li>
        {r.people.map((x, i) => <li key={i} className={row}>
          <span className="min-w-0 flex-1 truncate">{housemateLabel(x.who)}</span>
          {x.who === 'kid' ? <label className="flex items-center gap-1.5 text-sm">{tr('phases.household.age', 'Age')}
            <select className="h-8 rounded-xl bg-card px-2 font-bold" value={x.age ?? 5} onChange={(e) => set({ people: person(i, { age: Number(e.target.value) }) })}>
              {Array.from({ length: 18 }, (_, a) => <option key={a} value={a}>{a}</option>)}</select></label>
            : <PaysTick on={!!x.pays} who={housemateLabel(x.who)} onChange={(on) => set({ people: person(i, { pays: on }), myShare: null })} />}
          <button type="button" aria-label={tr('phases.residence.remove', 'Remove {{who}}', { who: housemateLabel(x.who) })}
            onClick={() => set({ people: r.people.filter((_, j) => j !== i), myShare: null, ...(r.people.length === 1 ? { mePays: true } : {}) })}
            className="-mr-1 grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:text-destructive"><X size={16} aria-hidden="true" /></button>
        </li>)}
      </ul>
      {r.people.length >= 12 ? null : adding
        ? <div role="group" aria-label={tr('phases.residence.add_someone', 'Add someone')} className="flex flex-wrap gap-1.5">{HOUSEMATES.map((who) => <button key={who} type="button" onClick={() => { setR(addPerson(r, who)); setAdding(false) }}
            className="inline-flex items-center gap-1 rounded-full bg-muted px-3.5 py-2 text-sm font-extrabold hover:bg-raised"><Plus size={14} aria-hidden="true" />{housemateLabel(who)}</button>)}</div>
        : <button type="button" onClick={() => setAdding(true)} className="inline-flex w-fit items-center gap-1 rounded-full bg-muted px-3.5 py-2 text-sm font-extrabold hover:bg-raised"><Plus size={15} aria-hidden="true" />{tr('phases.residence.add_someone', 'Add someone')}</button>}
    </div>

    {r.people.length ? <div className="grid gap-2 rounded-xl border-2 border-border p-3">
      {r.mePays && others ? <>
        <label className="grid gap-2">
          <span className="flex flex-wrap items-baseline justify-between gap-x-2 text-[15px] font-extrabold">
            <span>{tr('phases.residence.your_share', 'You pay {{n}}%', { n: mine })}</span>
            <span className="text-sm font-bold text-muted-foreground">{others === 1
              ? tr('phases.residence.they_pay', 'they pay {{n}}%', { n: 100 - mine })
              : tr('phases.residence.each_pays', 'the others pay {{n}}% each', { n: othersShareOf(r) })}</span>
          </span>
          <input type="range" min={5} max={95} step={5} value={mine} onChange={(e) => set({ myShare: Number(e.target.value) })}
            aria-label={tr('phases.residence.your_share_label', 'Your share of the bills')} className="w-full accent-[var(--org-primary-color)]" />
        </label>
        {r.myShare != null ? <button type="button" onClick={() => set({ myShare: null })} className="w-fit text-sm font-bold text-[var(--org-primary-color)]">{tr('phases.residence.even', 'Split it evenly')}</button> : null}
      </> : <p className="text-sm font-bold text-muted-foreground">{payers(r) === 0
        ? tr('phases.residence.nobody_pays', 'Tick whoever pays the bills.')
        : r.mePays ? tr('phases.residence.you_pay_all', 'You pay all the bills.') : tr('phases.residence.they_cover', 'They cover the bills.')}</p>}
    </div> : null}

    <Button size="sm" variant="surface" className="w-fit" onClick={() => onDone(r)}>{tr('goals.routine_action.done', 'Done')}</Button>
  </div>
}
