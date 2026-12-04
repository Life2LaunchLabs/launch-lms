'use client'

import { Check, Compass } from '@phosphor-icons/react'
import type { ReactNode } from 'react'

const edge = 'border-2 border-b-[5px] rounded-[18px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand'

/**
 * A big answer in a coach activity (D-14). Pick one uses role radio, pick some uses checkbox. Faded is an option
 * the learner can no longer pick (the limit is reached, or the beat moved on).
 */
export function ActivityOption({ label, icon, selected = false, faded = false, multiple = false, onSelect }: {
  label: string
  icon?: ReactNode
  selected?: boolean
  faded?: boolean
  multiple?: boolean
  onSelect?: () => void
}) {
  return <button type="button" role={multiple ? 'checkbox' : 'radio'} aria-checked={selected} aria-disabled={faded || undefined} onClick={faded ? undefined : onSelect} data-activity-option
    className={`${edge} flex w-full items-center gap-3.5 py-3.5 pl-3.5 pr-4 text-left ${selected ? 'border-brand bg-brand-soft' : 'border-border bg-card hover:border-brand/50'} ${faded ? 'cursor-default opacity-45' : ''}`}>
    <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${selected ? 'bg-brand text-white' : 'bg-brand-soft text-brand'}`} aria-hidden="true">{icon || <Compass size={22} weight="fill" />}</span>
    <span className={`min-w-0 flex-1 text-[15px] font-semibold leading-[22px] tracking-[-0.02em] [word-break:break-word] ${selected ? 'text-brand-ink' : 'text-foreground'}`}>{label}</span>
  </button>
}

/** A pick-several tile in a coach activity (D-14). */
export function ActivityTile({ label, icon, selected = false, onSelect }: { label: string; icon?: ReactNode; selected?: boolean; onSelect?: () => void }) {
  return <button type="button" role="checkbox" aria-checked={selected} onClick={onSelect} data-activity-tile
    className={`${edge} relative flex h-[104px] w-[106px] flex-col items-center justify-center gap-2 px-1.5 ${selected ? 'border-brand bg-brand-soft text-brand-ink' : 'border-border bg-card text-foreground hover:border-brand/50'}`}>
    <span className={selected ? 'text-brand' : 'text-foreground/70'} aria-hidden="true">{icon || <Compass size={28} weight="fill" />}</span>
    <span className="max-w-full text-center text-[13px] font-semibold leading-[18px] tracking-[-0.02em] [word-break:break-word]">{label}</span>
    {selected ? <span aria-hidden="true" className="absolute right-1 top-1 grid size-[22px] place-items-center rounded-full bg-brand text-white"><Check size={14} weight="bold" /></span> : null}
  </button>
}
