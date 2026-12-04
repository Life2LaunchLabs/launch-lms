'use client'

import { X } from '@phosphor-icons/react'
import { CoachFace, CoachLine } from '@components/Hub/library'
import type { Went } from '@services/coach/activityThread'
import { tr } from '@/lib/tr'

const push = 'h-12 w-full rounded-[16px] border-2 border-b-[5px] text-[13px] font-extrabold uppercase tracking-[0.08em] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand'

const whereLabel = (item: Went, whose?: string) => {
  if (item.where === 'project') return whose ? tr('coach.made.project_of', 'Added to {{name}}’s portfolio projects', { name: whose }) : tr('coach.made.project', 'Added to your portfolio projects')
  if (item.where === 'experience') return whose ? tr('coach.made.experience_of', 'Added to {{name}}’s experiences', { name: whose }) : tr('coach.made.experience', 'Added to your experiences')
  return whose ? tr('coach.made.portfolio_of', 'Added to {{name}}’s portfolio', { name: whose }) : tr('coach.made.portfolio', 'Added to your portfolio')
}

/** Where what an activity made went (CH-16): one green box per place, with the pieces it holds. */
export function WentBox({ went, whose, compact = false }: { went: Went[]; whose?: string; compact?: boolean }) {
  if (!went.length) return null
  return <div className="flex flex-col gap-3" data-went-box>
    {went.map((item) => <section key={item.where} className={`rounded-[20px] border-2 border-b-[5px] border-emerald-600 bg-emerald-50 dark:bg-emerald-500/15 ${compact ? 'px-5 py-3.5' : 'px-5 py-4'}`}>
      <p className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-emerald-700 dark:text-emerald-400">{whereLabel(item, whose)}</p>
      {compact
        ? <p className="mt-1 text-[15px] font-semibold leading-5 text-foreground">{item.items.length ? `${item.title}: ${item.items.join(', ')}` : item.title}</p>
        : <>
          <p className="mt-1.5 text-[18px] font-bold leading-6 text-foreground">{item.title}</p>
          {item.items.length ? <ul className="mt-3 flex flex-wrap gap-2">{item.items.map((piece) => <li key={piece} className="rounded-full bg-card px-3 py-1.5 text-[14px] font-semibold leading-5 text-foreground">{piece}</li>)}</ul> : null}
        </>}
    </section>)}
  </div>
}

/**
 * The moment an activity finishes (CH-16): Coach says it kept what the learner made, the boxes say where it went, and
 * Back to my plan leaves. Nothing more to do.
 */
export function MadeMoment({ eyebrow, name, went, onLeave }: { eyebrow: string; name: string; went: Went[]; onLeave: () => void }) {
  const said = name
    ? tr('coach.made.said_named', 'Nice work, {{name}}! I put this in your portfolio so you can use it later.', { name })
    : tr('coach.made.said', 'Nice work! I put this in your portfolio so you can use it later.')
  return <div className="mx-auto flex h-[100dvh] max-w-[480px] flex-col bg-background" data-made-moment>
    <div className="flex items-center gap-3 px-6 pt-5">
      <button type="button" onClick={onLeave} aria-label={tr('coach.activity.close', 'Close')} className="grid size-10 place-items-center rounded-full hover:bg-foreground/[0.06] focus-visible:outline-2 focus-visible:outline-brand"><X size={22} weight="bold" aria-hidden="true" /></button>
      <div className="h-2.5 flex-1 rounded-full bg-emerald-600" role="progressbar" aria-valuenow={100} aria-valuemin={0} aria-valuemax={100} />
    </div>
    <p className="truncate px-6 pt-3 text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">{eyebrow}</p>
    <div className="flex min-h-0 flex-1 flex-col justify-center gap-4 overflow-y-auto px-6 py-6">
      <span className="self-center"><CoachFace emote="cheer" size={120} /></span>
      <CoachLine>{said}</CoachLine>
      <WentBox went={went} />
    </div>
    <div className="px-6 pb-6 pt-2">
      <button type="button" onClick={onLeave} className={`${push} border-brand border-b-[color:color-mix(in_srgb,hsl(var(--brand))_70%,black)] bg-brand text-white`}>{tr('coach.made.back_to_my_plan', 'Back to my plan')}</button>
    </div>
  </div>
}
