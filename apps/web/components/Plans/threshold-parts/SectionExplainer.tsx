'use client'

import type { ElementType } from 'react'
import { ChatsCircle, MagnifyingGlass, RocketLaunch, Scales, Shuffle } from '@phosphor-icons/react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@components/ui/dialog'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { THRESHOLD_SECTIONS, sectionExplainer, sectionTitle, thresholdVars, type ThresholdSection } from './sections'

const PICTURE: Record<ThresholdSection, ElementType> = { communication: ChatsCircle, analysis: MagnifyingGlass, synthesis: Shuffle, valuing: Scales, execution: RocketLaunch }

// A bottom sheet on phone, a centered dialog on desktop (the same frame as the goal's edit sheet).
const SHEET = 'bottom-0 left-0 top-auto flex max-h-[92dvh] max-w-none translate-x-0 translate-y-0 flex-col items-center gap-3.5 overflow-y-auto rounded-t-[28px] border-b-0 px-6 pt-7 pb-[max(1.5rem,env(safe-area-inset-bottom))] data-[state=closed]:zoom-out-100 data-[state=open]:zoom-in-100 data-[state=open]:slide-in-from-bottom-8 sm:bottom-auto sm:left-[50%] sm:top-[50%] sm:max-w-[420px] sm:translate-x-[-50%] sm:translate-y-[-50%] sm:rounded-[28px] sm:border-b sm:data-[state=open]:slide-in-from-bottom-0'

/** The body of D-40, without the sheet around it (used by the sheet and its specimen). */
export function SectionExplainerBody({ section, onDone, heading = 'h2' }: { section: ThresholdSection; onDone?: () => void; heading?: 'h2' | 'title' }) {
  const copy = sectionExplainer(section)
  const Picture = PICTURE[section]
  const term = sectionTitle(section)
  return <div data-th="" style={thresholdVars(section)} className="flex w-full flex-col items-center gap-3.5 text-center">
    <div className="flex h-[150px] w-full items-center justify-center rounded-3xl bg-[var(--th-tint)] text-[var(--th)]" aria-hidden="true"><Picture size={88} weight="duotone" /></div>
    <span className="rounded-xl bg-[var(--th-tint)] px-2.5 py-1 text-xs font-bold uppercase tracking-[0.08em] text-[var(--th-ink)]">{term}</span>
    {heading === 'title'
      ? <DialogTitle className="text-2xl font-extrabold leading-tight text-foreground">{copy.question}</DialogTitle>
      : <h2 className="text-2xl font-extrabold leading-tight text-foreground">{copy.question}</h2>}
    {heading === 'title'
      ? <DialogDescription className="text-[15px] leading-snug text-muted-foreground">{copy.meaning}</DialogDescription>
      : <p className="text-[15px] leading-snug text-muted-foreground">{copy.meaning}</p>}
    <div className="grid w-full gap-2.5 rounded-[18px] bg-muted px-4 py-3.5 text-left">
      <p className="text-sm font-bold text-foreground">{tr('plans.threshold.info.tips', 'Make the most of it')}</p>
      <ol className="grid gap-2.5">
        {copy.tips.map((tip, index) => <li key={index} className="flex items-start gap-2.5 text-sm leading-snug text-foreground">
          <span className="flex size-[22px] shrink-0 items-center justify-center rounded-full bg-[var(--th)] text-xs font-bold text-white" aria-hidden="true">{index + 1}</span>
          <span className="pt-px">{tip}</span>
        </li>)}
      </ol>
    </div>
    <button type="button" onClick={onDone} className="w-full rounded-[26px] bg-[var(--th)] py-3.5 text-[15px] font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--th)]">{tr('plans.threshold.info.got_it', 'Got it')}</button>
  </div>
}

/**
 * D-40 Section explainer sheet: a small picture, the section's term, what it's for, three tips and Got it (TR-05).
 * A bottom sheet on phone, a centered dialog on desktop.
 */
export function SectionExplainer({ section, open, onOpenChange }: {
  section: ThresholdSection
  open: boolean
  onOpenChange: (open: boolean) => void // eslint-disable-line no-unused-vars
}) {
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className={SHEET}>
      <SectionExplainerBody section={section} heading="title" onDone={() => onOpenChange(false)} />
    </DialogContent>
  </Dialog>
}

/** The body of the whole-threshold explainer (TR-05): what a threshold is and the five sections in order. */
export function ThresholdExplainerBody({ onDone, heading = 'h2' }: { onDone?: () => void; heading?: 'h2' | 'title' }) {
  const Title = heading === 'title' ? DialogTitle : 'h2'
  const Lead = heading === 'title' ? DialogDescription : 'p'
  return <div className="flex w-full flex-col gap-3 text-left">
    <Title className="text-2xl font-extrabold leading-tight text-foreground">{tr('plans.threshold.info.all.title', 'Thresholds')}</Title>
    <Lead className="text-sm leading-snug text-foreground">{tr('plans.threshold.info.all.lead', 'A threshold is the stretch between one phase of your life and the next. It can feel exciting, scary, or both. That’s normal.')}</Lead>
    <p className="text-[13px] font-bold leading-snug text-foreground">{tr('plans.threshold.info.all.method', 'We use the CASVE cycle, a method career counselors use for big decisions. Five parts, in order, and you can go back to any of them:')}</p>
    <ol className="grid gap-3 rounded-2xl bg-card p-3.5">
      {THRESHOLD_SECTIONS.map((section, index) => <li key={section} data-th="" style={thresholdVars(section)} className="flex items-start gap-2.5">
        <span className="flex size-[22px] shrink-0 items-center justify-center rounded-full bg-[var(--th)] text-xs font-bold text-white" aria-hidden="true">{index + 1}</span>
        <span className="grid gap-0.5"><span className="text-sm font-bold text-foreground">{sectionTitle(section)}</span><span className="text-xs leading-snug text-muted-foreground">{sectionExplainer(section).meaning}</span></span>
      </li>)}
    </ol>
    <p className="text-xs leading-snug text-muted-foreground">{tr('plans.threshold.info.all.bridges', 'Check-ins use Bridges’ transition model: Letting go, In between, Starting new.')}</p>
    <button type="button" onClick={onDone} className="w-full rounded-[26px] bg-foreground py-3 text-sm font-bold text-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">{tr('plans.threshold.info.got_it', 'Got it')}</button>
  </div>
}

/** The whole-threshold explainer as a sheet on phone and a dialog on desktop. */
export function ThresholdExplainer({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) { // eslint-disable-line no-unused-vars
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className={cn(SHEET, 'items-stretch bg-[color-mix(in_srgb,#7c5ce6_8%,hsl(var(--popover)))]')}>
      <ThresholdExplainerBody heading="title" onDone={() => onOpenChange(false)} />
    </DialogContent>
  </Dialog>
}
