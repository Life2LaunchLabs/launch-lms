'use client'
/* eslint-disable no-unused-vars -- parameter names in function types */

import React from 'react'
import { Plus, X } from 'lucide-react'
import { Button } from '@components/ui/button'
import type { Housemate } from '@services/life/life'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { HOMES, HOUSEMATES, PAYERS, defaultPayer, homeKey, homeLabel, housemateLabel, payerLabel, type Residence } from '../residence'

const field = 'h-11 w-full rounded-xl border-2 border-border bg-background px-3 text-[15px] font-bold'
const label = 'text-sm font-bold text-muted-foreground'

/**
 * Where the learner lives in a phase, in one place: what the home is (a dropdown of bedrooms or a dorm), the people
 * living there (none is on my own; kept loose on purpose: who they are to the learner, and a kid's age), and who pays
 * the bills. The budget reads what it needs from these.
 */
export default function ResidencePicker({ value, onDone }: { value: Residence; onDone: (r: Residence) => void }) {
  const [home, setHome] = React.useState(value.home)
  const [people, setPeople] = React.useState<Housemate[]>(value.people)
  const [pays, setPays] = React.useState(value.pays)
  const [adding, setAdding] = React.useState(false)
  const add = (who: Housemate['who']) => { const next = [...people, who === 'kid' ? { who, age: 5 } : { who }]; setPeople(next); setAdding(false); if (!pays) setPays(defaultPayer(next)) }
  const drop = (i: number) => { const next = people.filter((_, j) => j !== i); setPeople(next); if (!next.length) setPays(null) }
  return <div className="grid gap-5">
    <label className="grid gap-1.5"><span className={label}>{tr('phases.residence.home', 'Type of place')}</span>
      <select className={field} value={homeKey(home)} onChange={(e) => setHome(HOMES.find((h) => h.key === e.target.value)?.home || null)}>
        <option value="">{tr('phases.residence.pick_home', 'Pick one')}</option>
        {HOMES.map((h) => <option key={h.key} value={h.key}>{homeLabel(h.home)}</option>)}
      </select>
    </label>

    <div className="grid gap-1.5">
      <span className={label}>{tr('phases.residence.who_lives_there', 'Who lives there')}</span>
      <ul className="grid gap-1.5">
        <li className="rounded-xl bg-muted px-3 py-2.5 font-bold">{people.length ? tr('phases.residence.me', 'Me') : tr('phases.residence.just_me', 'Just me')}</li>
        {people.map((x, i) => <li key={i} className="flex items-center gap-2 rounded-xl bg-muted px-3 py-1.5 font-bold">
          <span className="flex-1">{housemateLabel(x.who)}</span>
          {x.who === 'kid' ? <label className="flex items-center gap-1.5 text-sm">{tr('phases.household.age', 'Age')}
            <select className="h-9 rounded-xl bg-card px-2 font-bold" value={x.age ?? 5} onChange={(e) => setPeople(people.map((y, j) => (j === i ? { ...y, age: Number(e.target.value) } : y)))}>
              {Array.from({ length: 18 }, (_, a) => <option key={a} value={a}>{a}</option>)}</select></label> : null}
          <button type="button" aria-label={tr('phases.residence.remove', 'Remove {{who}}', { who: housemateLabel(x.who) })} onClick={() => drop(i)} className="grid size-8 place-items-center rounded-full text-muted-foreground hover:text-destructive"><X size={16} aria-hidden="true" /></button>
        </li>)}
      </ul>
      {people.length >= 12 ? null : adding
        ? <div role="group" aria-label={tr('phases.residence.add_someone', 'Add someone')} className="flex flex-wrap gap-1.5">{HOUSEMATES.map((who) => <button key={who} type="button" onClick={() => add(who)}
            className="inline-flex items-center gap-1 rounded-full bg-muted px-3.5 py-2 text-sm font-extrabold hover:bg-raised"><Plus size={14} aria-hidden="true" />{housemateLabel(who)}</button>)}</div>
        : <button type="button" aria-expanded={false} onClick={() => setAdding(true)} className="inline-flex w-fit items-center gap-1 rounded-full bg-muted px-3.5 py-2 text-sm font-extrabold hover:bg-raised"><Plus size={15} aria-hidden="true" />{tr('phases.residence.add_someone', 'Add someone')}</button>}
    </div>

    {people.length ? <div role="radiogroup" aria-label={tr('phases.residence.who_pays', 'Who pays the bills')} className="grid gap-1.5">
      <span className={label}>{tr('phases.residence.who_pays', 'Who pays the bills')}</span>
      {PAYERS.map((p) => <button key={p} type="button" role="radio" aria-checked={pays === p} onClick={() => setPays(p)}
        className={cn('rounded-xl px-3.5 py-2.5 text-left text-[15px] font-bold shadow-[0_0_0_2px_hsl(var(--border))]', pays === p ? 'bg-foreground text-background shadow-none' : 'bg-card hover:bg-muted')}>{payerLabel(p)}</button>)}
    </div> : null}

    <Button size="sm" variant="surface" className="w-fit" onClick={() => onDone({ home, people, pays: people.length ? pays || defaultPayer(people) : null })}>{tr('goals.routine_action.done', 'Done')}</Button>
  </div>
}
