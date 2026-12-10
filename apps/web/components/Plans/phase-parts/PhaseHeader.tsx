'use client'

import type { ReactNode } from 'react'
import { CaretLeft, DotsThree } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'

/** The look of the buttons over the photo, for a menu trigger passed as `menu`. */
export const phaseHeaderFloat = 'flex h-[34px] items-center gap-1 rounded-full bg-white/90 text-[13px] font-extrabold text-[#10191e] shadow-sm backdrop-blur focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white'

const LOOKS = {
  phone: { photo: 'h-[150px]', bar: 'top-[52px]', still: 'sticky top-0', title: 'text-[30px]', titleWrap: 'px-5 pb-5 pt-1', sheet: 'rounded-t-[28px] px-5 pb-8 pt-6' },
  desktop: { photo: 'h-[220px] rounded-t-[20px]', bar: 'top-4', still: '', title: 'text-[34px]', titleWrap: 'pb-6 pt-2', sheet: 'rounded-[28px] px-7 pb-8 pt-7' },
  auto: {
    photo: 'h-[150px] md:h-[220px] md:rounded-t-[20px]', bar: 'top-[52px] md:top-4', still: 'max-md:sticky max-md:top-0', title: 'text-[30px] md:text-[34px]',
    titleWrap: 'px-5 pb-5 pt-1 md:px-0 md:pb-6 md:pt-2', sheet: 'rounded-t-[28px] px-5 pb-8 pt-6 md:rounded-[28px] md:px-7 md:pt-7',
  },
}

/**
 * Phase header: the phase's picture (the learner's photo, else its colorway as `background`) with Map and More over it, fading into the look's
 * lower surface (shell), then on that surface when it is, the name, and the dates, place and living situation, and
 * the page's tabs. The page itself (children) sits on a raised sheet (popover) whose rounded top starts under the
 * tabs; on a computer its bottom corners are rounded too. On a phone the photo runs edge to edge and stays put while
 * the rest is pulled up over it; on a computer it is a card with rounded top corners. `layout` forces one.
 */
export function PhaseHeader({ title, when, detail, photoUrl, background, onBack, onMore, menu, credit, tabs, layout = 'auto', className, sheetClassName, children }: {
  title: string
  /** When it is, such as "Now · 7 months left". */
  when?: string
  /** Dates, place and living situation. */
  detail?: string
  photoUrl?: string | null
  /** What shows without a photo: the phase's colorway (`LAUNCH_BANNERS[].css`), the same one its map card shows. */
  background?: string
  onBack?: () => void
  onMore?: () => void
  /** A menu of its own in place of the More button: its trigger should use `phaseHeaderFloat`. */
  menu?: ReactNode
  /** The photo's credit, over its corner (a place photo's author and license). */
  credit?: ReactNode
  /** The tab cards under the title (PhaseTabs). */
  tabs?: ReactNode
  layout?: 'auto' | 'phone' | 'desktop'
  className?: string
  sheetClassName?: string
  /** The page under the tabs, on the raised sheet. */
  children?: ReactNode
}) {
  // Tailwind only builds classes written out in full, so each layout's classes are spelled out here.
  const look = LOOKS[layout]
  const Root = children ? 'div' : 'header'
  return <Root data-phase-header="" className={cn('grid', className)}>
    <div className={cn('relative overflow-hidden bg-[linear-gradient(164deg,#1a8be0_8%,#081588_85%)]', look.photo, children ? look.still : '')} style={background ? { background } : undefined} data-colorway={background && !photoUrl ? '' : undefined}>
      {photoUrl
        ? <img src={photoUrl} alt="" className="absolute inset-0 h-full w-full object-cover" onError={(event) => { event.currentTarget.style.display = 'none' }} />
        : background ? null : <span aria-hidden="true"><span className="absolute -right-16 -top-10 h-[345px] w-[345px] rounded-full bg-white/15" /><span className="absolute -bottom-36 -left-20 h-[253px] w-[253px] rounded-full bg-white/10" /></span>}
      {/* The photo fades into the lower surface the title sits on. */}
      <span aria-hidden="true" data-fade="" className="pointer-events-none absolute inset-x-0 bottom-0 h-[71px] bg-gradient-to-b from-transparent to-[hsl(var(--shell))]" />
      {credit}
      <div className={cn('absolute inset-x-4 flex items-center justify-between', look.bar)}>
        {onBack ? <button type="button" onClick={onBack} className={cn(phaseHeaderFloat, 'pl-2 pr-3.5')}><CaretLeft size={18} weight="bold" aria-hidden="true" />{tr('plans.phase_header.map', 'Map')}</button> : <span />}
        {menu || (onMore ? <button type="button" onClick={onMore} aria-label={tr('plans.phase_header.more', 'Edit this phase')} className={cn(phaseHeaderFloat, 'w-[34px] justify-center')}><DotsThree size={18} weight="bold" aria-hidden="true" /></button> : null)}
      </div>
    </div>
    <div className={cn('relative z-10 grid justify-items-start gap-1 bg-shell', look.titleWrap)}>
      {when ? <span className="rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase leading-[1.3] tracking-[0.04em] text-[var(--org-primary-color)]" style={{ background: 'color-mix(in srgb,var(--org-primary-color) 18%,transparent)' }}>{when}</span> : null}
      <h1 className={cn('font-bold leading-[1.15] text-foreground', look.title)}>{title}</h1>
      {detail ? <p className="text-[13px] font-semibold leading-[1.3] text-muted-foreground">{detail}</p> : null}
      {tabs ? <div className="mt-3.5 w-full min-w-0">{tabs}</div> : null}
    </div>
    {children ? <div data-phase-sheet="" className={cn('relative z-10 min-w-0 bg-popover text-popover-foreground', look.sheet, sheetClassName)}>{children}</div> : null}
  </Root>
}
