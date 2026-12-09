'use client'

import React from 'react'
import { Check, Star } from 'lucide-react'

/** How a choice question draws its options: a lettered list (the default), pills, a sized scale, cards with an icon and description, or a row of stars (lowest first). */
export type ChoiceStyle = 'list' | 'pills' | 'scale' | 'cards' | 'stars'

type Option = { id: string; text: string; icon?: string; description?: string }

const ring = 'border-[var(--org-primary-color)] ring-2 ring-[var(--org-primary-color)]'

export default function ChoiceOptions({ options, selected, multiple, style = 'list', onToggle }: {
  options: Option[]; selected: string[]; multiple: boolean; style?: ChoiceStyle
  // eslint-disable-next-line no-unused-vars
  onToggle: (id: string) => void
}) {
  const role = multiple ? 'checkbox' : 'radio'
  const item = (option: Option, index: number, className: string, body: React.ReactNode, name?: string) => {
    const id = option.id || String(index)
    const on = selected.includes(id)
    return <button key={id} type="button" role={role} aria-checked={on} aria-label={name} onClick={() => onToggle(id)} className={`${className} ${on ? ring : 'border-border hover:border-foreground/30'}`}>{body}</button>
  }
  const label = (option: Option, index: number) => option.text || `Option ${index + 1}`

  if (style === 'pills') {
    return <div role={multiple ? 'group' : 'radiogroup'} className="mt-6 flex flex-wrap gap-2.5">
      {options.map((option, index) => item(option, index, 'inline-flex min-h-11 items-center gap-2 rounded-full border bg-card px-5 py-2 text-sm font-semibold text-foreground shadow-sm transition',
        <>{option.icon ? <span aria-hidden="true">{option.icon}</span> : null}{label(option, index)}</>))}
    </div>
  }
  if (style === 'scale') {
    // Sized steps: each option a little larger than the one before, with the ends labelled.
    return <div className="mt-6">
      <div role={multiple ? 'group' : 'radiogroup'} className="flex items-end justify-between gap-2">
        {options.map((option, index) => item(option, index, 'flex flex-1 items-center justify-center rounded-xl border bg-card text-sm font-bold text-foreground shadow-sm transition',
          <span className="flex w-full items-center justify-center" style={{ height: 44 + index * (40 / Math.max(1, options.length - 1)) }} aria-hidden="true">{option.icon || index + 1}</span>, label(option, index)))}
      </div>
      <div className="mt-2 flex justify-between text-xs text-muted-foreground"><span>{options[0]?.text}</span><span>{options.at(-1)?.text}</span></div>
    </div>
  }
  if (style === 'stars') {
    // A row of stars, 1 to N: the picked one and every star before it filled, its words underneath.
    const picked = options.findIndex((option, index) => selected.includes(option.id || String(index)))
    return <div className="mt-6 flex justify-center"><div className="inline-grid gap-2">
      <div role="radiogroup" className="flex items-center justify-center gap-1.5 sm:gap-2.5" data-choice-stars>
        {options.map((option, index) => {
          const id = option.id || String(index)
          const filled = picked >= index
          return <button key={id} type="button" role="radio" aria-checked={picked === index} aria-label={`${index + 1} of ${options.length}: ${label(option, index)}`} onClick={() => onToggle(id)}
            className="rounded-full p-1 transition hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]">
            <Star aria-hidden="true" className={`h-11 w-11 sm:h-12 sm:w-12 ${filled ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground/40'}`} strokeWidth={1.75} />
          </button>
        })}
      </div>
      <div className="flex justify-between gap-3 px-1 text-xs font-semibold text-muted-foreground">
        <span>{options[0]?.text}</span><b className="text-sm text-foreground">{picked >= 0 ? label(options[picked], picked) : ''}</b><span>{options.at(-1)?.text}</span>
      </div>
    </div></div>
  }
  if (style === 'cards') {
    return <div role={multiple ? 'group' : 'radiogroup'} className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
      {options.map((option, index) => item(option, index, 'relative flex flex-col items-start gap-2 rounded-2xl border bg-card p-4 text-left shadow-sm transition',
        <>
          {option.icon ? <span aria-hidden="true" className="text-2xl leading-none">{option.icon}</span> : null}
          <span className="font-semibold text-foreground">{label(option, index)}</span>
          {option.description ? <span className="text-sm text-muted-foreground">{option.description}</span> : null}
          {selected.includes(option.id || String(index)) ? <Check aria-hidden="true" size={16} className="absolute right-3 top-3 text-[var(--org-primary-color)]" /> : null}
        </>))}
    </div>
  }
  return <div role={multiple ? 'group' : 'radiogroup'} className="mt-6 space-y-3">
    {options.map((option, index) => {
      const on = selected.includes(option.id || String(index))
      return item(option, index, 'flex w-full items-center gap-4 rounded-xl border bg-card p-4 text-left shadow-sm transition', <>
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-sm font-bold ${on ? 'border-[var(--org-primary-color)] bg-[var(--org-primary-color)] text-white' : 'border-border text-muted-foreground'}`}>{String.fromCharCode(65 + index)}</span>
        <span className="min-w-0 flex-1 text-foreground">{label(option, index)}</span>
      </>)
    })}
  </div>
}
