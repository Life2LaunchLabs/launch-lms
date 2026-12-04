'use client'

import Link from 'next/link'
import { MapPin } from 'lucide-react'
import { Button } from '@components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@components/ui/dialog'
import type { Phase } from '@services/life/life'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { sheetLook } from './PlanThisPhase'

/**
 * What's next (PH-17), for now a placeholder: the options after this phase on the map and the one picked, with
 * the way to the map, where options are added, compared and ranked.
 */
export default function WhatsNext({ open, onClose, options, picked, mapHref, phaseTitle }: { open: boolean; onClose: () => void; options: Phase[]; picked: Phase | null; mapHref: string; phaseTitle: string }) {
  const lead = picked ? tr('plans.next.picked', 'You’re going for {{title}}.', { title: picked.title })
    : options.length ? tr('plans.next.weighing', '{{count}} options on your map. Pick the one you’re going for.', { count: options.length })
      : tr('plans.next.nothing', 'What comes after {{title}}? Put your options on the map, even ones you’re not sure about. Then pick the one you’re going for.', { title: phaseTitle })
  return <Dialog open={open} onOpenChange={(next) => { if (!next) onClose() }}>
    <DialogContent className={cn(sheetLook, 'max-w-[420px] gap-4')}>
      <div className="grid gap-1 pr-10">
        <DialogTitle className="text-2xl font-extrabold">{tr('plans.planning.next', 'What’s next')}</DialogTitle>
        <DialogDescription className="font-semibold">{lead}</DialogDescription>
      </div>
      {options.length ? <ul className="grid gap-2">{options.map((p) => <li key={p.id} className={cn('rounded-2xl border-2 px-3.5 py-2.5 font-extrabold', picked?.id === p.id ? 'border-[var(--org-primary-color)]' : 'border-border border-dashed')}>
        {p.title}{picked?.id === p.id ? <span className="ml-2 text-xs font-bold text-[var(--org-primary-color)]">{tr('plans.next.decided', 'Decided')}</span> : null}
      </li>)}</ul> : null}
      <Button variant="surface" className="w-fit" asChild><Link href={mapHref}><MapPin size={15} aria-hidden="true" />{options.length ? tr('plans.next.open_map', 'Open the map') : tr('plans.next.add_options', 'Add options on the map')}</Link></Button>
    </DialogContent>
  </Dialog>
}
