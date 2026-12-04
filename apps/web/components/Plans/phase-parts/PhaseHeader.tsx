'use client'

import type { ReactNode } from 'react'
import { CaretLeft, DotsThree } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'

/** The look of the buttons over the photo, for a menu trigger passed as `menu`. */
export const phaseHeaderFloat = 'flex h-[34px] items-center gap-1 rounded-full bg-white/90 text-[13px] font-extrabold text-[#10191e] shadow-sm backdrop-blur focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white'

const LOOKS = {
  phone: { root: '', photo: 'h-[230px]', bar: 'top-14', sheet: '-mt-7 rounded-t-[28px] bg-background px-5 pb-2 pt-5', title: 'text-[30px]' },
  desktop: { root: 'gap-5', photo: 'h-[220px] rounded-[20px]', bar: 'top-4', sheet: '', title: 'text-[34px]' },
  auto: { root: 'md:gap-5', photo: 'h-[230px] md:h-[220px] md:rounded-[20px]', bar: 'top-14 md:top-4', sheet: '-mt-7 rounded-t-[28px] bg-background px-5 pb-2 pt-5 md:mt-0 md:rounded-none md:bg-transparent md:p-0', title: 'text-[30px] md:text-[34px]' },
}

/**
 * D-30 Phase header: the phase's photo (the learner's, or the place) with Map and More over it, then its title
 * sheet: when it is, the name, and the dates, place and living situation. On a phone the photo runs edge to edge
 * and the sheet overlaps it; on a computer the photo is a rounded card above the title. `layout` forces one.
 */
export function PhaseHeader({ title, when, detail, photoUrl, onBack, onMore, menu, credit, layout = 'auto', className }: {
  title: string
  /** When it is, such as "Now · 7 months left". */
  when?: string
  /** Dates, place and living situation. */
  detail?: string
  photoUrl?: string | null
  onBack?: () => void
  onMore?: () => void
  /** A menu of its own in place of the More button: its trigger should use `phaseHeaderFloat`. */
  menu?: ReactNode
  /** The photo's credit, over its corner (a place photo's author and license). */
  credit?: ReactNode
  layout?: 'auto' | 'phone' | 'desktop'
  className?: string
}) {
  // Tailwind only builds classes written out in full, so each layout's classes are spelled out here.
  const look = LOOKS[layout]
  return <header className={cn('grid', look.root, className)}>
    <div className={cn('relative overflow-hidden bg-[linear-gradient(135deg,#3d7bdc,#1aa6a0)]', look.photo)}>
      {photoUrl
        ? <img src={photoUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
        : <span aria-hidden="true"><span className="absolute -right-16 -top-10 h-[345px] w-[345px] rounded-full bg-white/15" /><span className="absolute -bottom-36 -left-20 h-[253px] w-[253px] rounded-full bg-white/10" /><span className="absolute -bottom-24 right-6 h-[184px] w-[184px] rounded-full bg-white/10" /></span>}
      {credit}
      <div className={cn('absolute inset-x-4 flex items-center justify-between', look.bar)}>
        {onBack ? <button type="button" onClick={onBack} className={cn(phaseHeaderFloat, 'pl-2 pr-3.5')}><CaretLeft size={18} weight="bold" aria-hidden="true" />{tr('plans.phase_header.map', 'Map')}</button> : <span />}
        {menu || (onMore ? <button type="button" onClick={onMore} aria-label={tr('plans.phase_header.more', 'Edit this phase')} className={cn(phaseHeaderFloat, 'w-[34px] justify-center')}><DotsThree size={18} weight="bold" aria-hidden="true" /></button> : null)}
      </div>
    </div>
    <div className={cn('relative grid justify-items-start gap-1', look.sheet)}>
      {when ? <span className="rounded-full bg-brand-soft px-2.5 py-1 text-[10px] font-extrabold uppercase leading-[1.3] tracking-[0.04em] text-brand">{when}</span> : null}
      <h1 className={cn('font-bold leading-[1.15] text-foreground', look.title)}>{title}</h1>
      {detail ? <p className="text-[13px] font-semibold leading-[1.3] text-muted-foreground">{detail}</p> : null}
    </div>
  </header>
}
