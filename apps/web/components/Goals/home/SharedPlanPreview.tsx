'use client'

import React from 'react'
import useSWR from 'swr'
import { Plus } from 'lucide-react'
import { Button } from '@components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@components/ui/dialog'
import { stepDefinition } from '@components/Goals/steps'
import type { SharedPlanPreview as Preview } from '@services/goals/sharing'
import type { StepTypeKey } from '@services/goals/types'
import { swrFetcher } from '@services/utils/ts/requests'
import { initials, planSize, sharedByLine, takesLabel } from './sharedPlan'
import { tr } from '@/lib/tr'

/**
 * A plan someone shared with the learner, read in full before they say yes (PN-07): who shared it, every stage and
 * step and what each one takes. Adding it is the only thing that makes it theirs; "Not now" closes it and keeps nothing.
 */
export default function SharedPlanPreview({ previewKey, token, open, busy, onOpenChange, onAccept }: {
  previewKey: string | null
  token?: string
  open: boolean
  busy?: boolean
  onOpenChange: (open: boolean) => void // eslint-disable-line no-unused-vars -- a parameter name in a function type
  onAccept: () => void
}) {
  const { data, error, isLoading } = useSWR<Preview>(open && token && previewKey ? previewKey : null, (url: string) => swrFetcher(url, token), { revalidateOnFocus: false })
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="inset-0 left-0 top-0 flex h-[100svh] max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-0 p-0 sm:inset-auto sm:left-[50%] sm:top-[50%] sm:h-auto sm:max-h-[90svh] sm:max-w-xl sm:translate-x-[-50%] sm:translate-y-[-50%] sm:rounded-[28px] sm:border">
      <div className="flex h-14 shrink-0 items-center px-5 pr-14">
        <DialogTitle className="text-[17px] font-bold">{tr('goals.shared_plan.shared_with_you', 'Shared with you')}</DialogTitle>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">
        {isLoading ? <p className="py-10 text-center text-sm font-semibold text-muted-foreground">{tr('goals.shared_plan.loading', 'Loading the plan…')}</p> : null}
        {error ? <p className="py-10 text-center text-sm font-semibold text-muted-foreground">{tr('goals.shared_plan.unavailable', 'This plan is no longer waiting for you.')}</p> : null}
        {data ? <PlanOutline preview={data} /> : null}
      </div>
      <div className="grid shrink-0 gap-1 border-t border-border bg-background px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 sm:rounded-b-[28px]">
        <Button type="button" variant="brand" className="h-12 rounded-2xl text-base font-bold" disabled={busy || !data} onClick={onAccept}>
          <Plus size={20} aria-hidden="true" />{tr('goals.shared_plan.add_to_my_goals', 'Add to my goals')}
        </Button>
        <Button type="button" variant="ghost" className="h-11 font-semibold text-muted-foreground" onClick={() => onOpenChange(false)}>{tr('goals.shared_plan.not_now', 'Not now')}</Button>
      </div>
    </DialogContent>
  </Dialog>
}

function PlanOutline({ preview }: { preview: Preview }) {
  const who = preview.shared_by?.name || preview.organization?.name
  return <div className="grid gap-4">
    <div className="flex items-center gap-3 rounded-2xl bg-muted px-3 py-2.5">
      <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-background text-xs font-bold text-muted-foreground" aria-hidden="true">
        {preview.shared_by?.avatar_image ? <img src={preview.shared_by.avatar_image} alt="" className="size-full object-cover" /> : initials(who)}
      </span>
      <p className="text-sm font-semibold leading-5">{sharedByLine(preview)}</p>
    </div>
    <span className="h-2 rounded-full bg-brand" aria-hidden="true" />
    <div className="grid gap-2">
      <h2 className="text-[26px] font-extrabold leading-tight tracking-tight">{preview.title}</h2>
      <p className="text-sm font-semibold text-muted-foreground">{planSize(preview)}</p>
      {preview.description ? <p className="whitespace-pre-line text-[15px] leading-6">{preview.description}</p> : null}
    </div>
    {preview.stages.map((stage) => <section key={stage.stage_uuid || 'steps'} aria-label={stage.title || tr('goals.shared_plan.steps_label', 'Steps')} className="grid gap-2">
      {stage.title ? <h3 className="text-xs font-extrabold uppercase tracking-[0.06em] text-muted-foreground">{tr('goals.shared_plan.stage_title', 'Stage {{n}} · {{title}}', { n: preview.stages.filter((other) => other.title).indexOf(stage) + 1, title: stage.title })}</h3> : null}
      <ol className="grid gap-2">{stage.steps.map((step) => {
        const Icon = stepDefinition(step.type as StepTypeKey).icon
        const takes = takesLabel(step)
        return <li key={step.step_uuid} className="flex items-center gap-3 rounded-2xl px-3 py-3 shadow-[0_0_0_1.5px_hsl(var(--border))]">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground" aria-hidden="true"><Icon size={18} /></span>
          <span className="grid min-w-0">
            <span className="text-[15px] font-semibold leading-5">{step.title}</span>
            {takes ? <span className="text-xs font-semibold text-muted-foreground">{takes}</span> : null}
          </span>
        </li>
      })}</ol>
    </section>)}
  </div>
}
