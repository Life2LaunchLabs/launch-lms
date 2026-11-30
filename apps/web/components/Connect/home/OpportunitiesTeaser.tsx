'use client'

import React from 'react'
import { Briefcase, CalendarBlank, GraduationCap, MapPin } from '@phosphor-icons/react'
import { tr } from '@/lib/tr'

/** Made-up examples, faded behind the notice, so the section shows what it will hold. */
const SAMPLES = [
  { icon: Briefcase, title: () => tr('connect.opportunities.sample_internship', 'Summer internship · City Parks'), line: () => tr('connect.opportunities.sample_internship_line', 'Paid · 8 weeks · 2 mi away') },
  { icon: CalendarBlank, title: () => tr('connect.opportunities.sample_event', 'Healthcare careers night'), line: () => tr('connect.opportunities.sample_event_line', 'Thu 6pm · at a school near you') },
  { icon: GraduationCap, title: () => tr('connect.opportunities.sample_open_house', 'Community college open house'), line: () => tr('connect.opportunities.sample_open_house_line', 'Sat 10am · on campus') },
  { icon: MapPin, title: () => tr('connect.opportunities.sample_volunteer', 'Youth volunteer corps'), line: () => tr('connect.opportunities.sample_volunteer_line', 'Weekends · near you') },
]

/**
 * Opportunities near you (CN-15): says it's coming and what it will do. The cards behind the notice
 * are only a picture of what's coming; nothing here can be opened, searched or joined.
 */
export default function OpportunitiesTeaser({ className }: { className?: string }) {
  const headingId = React.useId()
  return <section aria-labelledby={headingId} className={className} data-opportunities-teaser>
    <h2 id={headingId} className="mb-3 text-[17px] font-bold tracking-tight">{tr('connect.opportunities.title', 'Opportunities near you')}</h2>
    <div className="relative overflow-hidden rounded-2xl">
      <ul aria-hidden="true" className="pointer-events-none flex select-none flex-col gap-2.5 opacity-70 blur-[1.5px] sm:max-w-[358px]">
        {SAMPLES.map((sample) => {
          const Icon = sample.icon
          return <li key={sample.title()} className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground"><Icon size={22} /></span>
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-semibold">{sample.title()}</span>
              <span className="block truncate text-[13px] text-muted-foreground">{sample.line()}</span>
            </span>
          </li>
        })}
      </ul>
      <div className="absolute inset-0 bg-gradient-to-b from-background/30 via-background/85 to-background" aria-hidden="true" />
      <div className="absolute inset-x-0 top-1/2 mx-auto flex max-w-[322px] -translate-y-1/3 flex-col items-center px-6 text-center">
        <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-bold text-violet-800 dark:bg-violet-500/20 dark:text-violet-200">{tr('connect.opportunities.coming_soon', 'Coming soon')}</span>
        <p className="mt-2 text-lg font-bold">{tr('connect.opportunities.stay_tuned', 'Stay tuned')}</p>
        <p className="mt-1 text-sm leading-[18px] text-muted-foreground">{tr('connect.opportunities.what_it_does', 'We’re adding internships, jobs, events and more from organizations near you.')}</p>
      </div>
    </div>
  </section>
}
