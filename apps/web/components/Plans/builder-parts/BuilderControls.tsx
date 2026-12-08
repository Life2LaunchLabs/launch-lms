'use client'

import { useId, type ReactNode } from 'react'
import { Switch } from '@components/ui/switch'
import { cn } from '@/lib/utils'

/** D-17 Toggle row: a setting with its one-line explanation and a switch (on, off). */
export function ToggleRow({ label, detail, checked, onChange, disabled = false, className }: { label: string; detail?: string; checked: boolean; onChange: (value: boolean) => void; disabled?: boolean; className?: string }) { // eslint-disable-line no-unused-vars
  const id = useId()
  return <div className={cn('flex items-center gap-3', className)}>
    <label htmlFor={id} className="grid min-w-0 flex-1 cursor-pointer gap-px">
      <span className="text-[13px] font-semibold leading-[18px] tracking-[-0.02em] text-foreground">{label}</span>
      {detail ? <span className="text-xs font-medium leading-4 tracking-[-0.02em] text-muted-foreground">{detail}</span> : null}
    </label>
    <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} className="data-[state=checked]:bg-[var(--plan-face,hsl(var(--brand)))]" />
  </div>
}

/** D-18 Two-option segmented control: who does something (The learner, Staff) and other either-or settings. */
export function Segmented<T extends string>({ label, options, value, onChange, disabled = false, size = 'sm', className }: { label: string; options: readonly [{ value: T; label: string }, { value: T; label: string }]; value: T; onChange: (value: T) => void; disabled?: boolean; size?: 'sm' | 'lg'; className?: string }) { // eslint-disable-line no-unused-vars
  // `lg` is the page-wide switch (a phase's resources: Browse and Saved).
  return <div role="radiogroup" aria-label={label} className={cn('grid grid-cols-2 bg-muted', size === 'lg' ? 'rounded-[14px] p-1' : 'rounded-[10px] p-[3px]', className)}>
    {options.map((option) => {
      const on = option.value === value
      return <button key={option.value} type="button" role="radio" aria-checked={on} disabled={disabled} onClick={() => onChange(option.value)}
        className={cn('font-semibold tracking-[-0.02em] transition-colors', size === 'lg' ? 'rounded-[11px] py-2.5 text-[15px] leading-5' : 'rounded-lg py-[7px] text-[13px] leading-[18px]', 'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--plan-face,hsl(var(--brand)))] disabled:opacity-50', on ? 'bg-card text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.08)]' : 'text-muted-foreground hover:text-foreground')}>
        {option.label}
      </button>
    })}
  </div>
}

/** D-19 Labeled field: a label above its input. Pass the input (or textarea) as children; it gets the id. */
export function LabeledField({ label, hint, children, className }: { label: string; hint?: string; children: (id: string) => ReactNode; className?: string }) { // eslint-disable-line no-unused-vars
  const id = useId()
  return <div className={cn('grid gap-1.5', className)}>
    <label htmlFor={id} className="text-[13px] font-semibold leading-[18px] tracking-[-0.02em] text-foreground">{label}</label>
    {children(id)}
    {hint ? <p className="text-xs font-medium leading-4 text-muted-foreground">{hint}</p> : null}
  </div>
}

/** The box a labeled field's input sits in, as the library draws it. */
export const FIELD_BOX = 'w-full rounded-[10px] border border-border bg-background px-3 py-2.5 text-[13px] leading-[18px] tracking-[-0.02em] text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--plan-face,hsl(var(--brand)))]'
