'use client'

import { CaretRight } from '@phosphor-icons/react'
import { useId, type ReactNode } from 'react'
import { Switch } from '@components/ui/switch'

/** The builder's sidebar fields (CH-78: every setting is in the sidebar). */
export const fieldBox = 'w-full rounded-xl border border-border bg-card px-3 py-2.5 text-[15px] leading-[22px] text-foreground outline-none focus:border-brand focus-visible:ring-2 focus-visible:ring-brand/30'

export function SidebarHeading({ children }: { children: ReactNode }) {
  return <h2 className="text-[18px] font-bold tracking-[-0.02em]">{children}</h2>
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string) => ReactNode }) { // eslint-disable-line no-unused-vars
  const id = useId()
  return <div className="flex flex-col gap-1.5">
    <label htmlFor={id} className="text-[15px] font-semibold tracking-[-0.01em]">{label}</label>
    {children(id)}
    {hint ? <p className="text-[13px] leading-[18px] text-muted-foreground">{hint}</p> : null}
  </div>
}

export function SelectField<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void }) { // eslint-disable-line no-unused-vars
  return <Field label={label}>{(id) => <div className="relative">
    <select id={id} value={value} onChange={(event) => onChange(event.target.value as T)} className={`${fieldBox} appearance-none pr-9`}>
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
    <CaretRight size={14} weight="bold" aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
  </div>}</Field>
}

export function TextField({ label, value, onChange, hint, multiline = false, maxLength, placeholder }: {
  label: string; value: string; onChange: (value: string) => void; hint?: string; multiline?: boolean; maxLength?: number; placeholder?: string // eslint-disable-line no-unused-vars
}) {
  return <Field label={label} hint={hint}>{(id) => multiline
    ? <textarea id={id} value={value} maxLength={maxLength} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} rows={3} className={`${fieldBox} resize-y [field-sizing:content] min-h-20`} />
    : <input id={id} value={value} maxLength={maxLength} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} className={fieldBox} />}</Field>
}

export function ToggleField({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (checked: boolean) => void }) { // eslint-disable-line no-unused-vars
  const id = useId()
  return <div className="flex items-start gap-3">
    <div className="min-w-0 flex-1">
      <label htmlFor={id} className="block text-[15px] font-semibold leading-[22px] tracking-[-0.01em]">{label}</label>
      {hint ? <p className="text-[13px] leading-[18px] text-muted-foreground">{hint}</p> : null}
    </div>
    <Switch id={id} checked={checked} onCheckedChange={onChange} className="mt-0.5 h-7 w-11 data-[state=checked]:bg-brand [&>span]:size-6 [&>span]:data-[state=checked]:translate-x-4" />
  </div>
}

/** A row of two or three choices (Kind, Card keeps). */
export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void }) { // eslint-disable-line no-unused-vars
  const id = useId()
  return <div className="flex flex-col gap-1.5">
    <span className="text-[15px] font-semibold tracking-[-0.01em]" id={id}>{label}</span>
    <div role="radiogroup" aria-labelledby={id} className="flex rounded-xl border border-border bg-foreground/[0.04] p-[3px]">
      {options.map((option) => <button key={option.value} type="button" role="radio" aria-checked={value === option.value} onClick={() => onChange(option.value)}
        className={`h-9 flex-1 rounded-[9px] px-2 text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand ${value === option.value ? 'border border-brand bg-background text-brand-ink' : 'text-muted-foreground hover:text-foreground'}`}>{option.label}</button>)}
    </div>
  </div>
}
