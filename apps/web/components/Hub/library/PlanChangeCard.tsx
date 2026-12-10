'use client'

import { Loader2 } from 'lucide-react'
import { tr } from '@/lib/tr'

/**
 * Coach offering a change to the learner's plan in the chat (D3, "ADD TO STAGE 1"): an eyebrow saying where it goes,
 * the step's title, and Add it / Not now (DEV-356).
 */
export function PlanChangeCard({ eyebrow, title, detail, busy = false, onAdd, onDismiss }: {
  eyebrow: string
  title: string
  detail?: string
  busy?: boolean
  onAdd: () => void
  onDismiss: () => void
}) {
  return <div className="rounded-2xl border border-border bg-card px-4 py-3.5" data-plan-change-card role="group" aria-label={`${eyebrow}: ${title}`}>
    <p className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-muted-foreground">{eyebrow}</p>
    <p className="mt-1.5 text-[15px] font-semibold leading-[21px] tracking-[-0.01em] text-foreground [word-break:break-word]">{title}</p>
    {detail ? <p className="mt-1 text-[13px] leading-[18px] text-muted-foreground">{detail}</p> : null}
    <div className="mt-3 flex items-center gap-2">
      <button type="button" onClick={onAdd} disabled={busy}
        className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand px-4 text-[12px] font-extrabold uppercase tracking-[0.06em] text-white transition hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60">
        {busy ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : null}{tr('coach.plan_change.add_it', 'Add it')}
      </button>
      <button type="button" onClick={onDismiss} disabled={busy}
        className="inline-flex h-9 items-center rounded-full px-3 text-[12px] font-extrabold uppercase tracking-[0.06em] text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60">
        {tr('coach.plan_change.not_now', 'Not now')}
      </button>
    </div>
  </div>
}
