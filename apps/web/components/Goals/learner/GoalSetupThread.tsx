'use client'

import React, { type Dispatch } from 'react'
import type { ThreadEvent } from '@services/coach/activityThread'
import { useRouter } from 'next/navigation'
import { useSWRConfig } from 'swr'
import { toast } from 'react-hot-toast'
import { Check, Stack } from '@phosphor-icons/react'
import { tr } from '@/lib/tr'
import { useLHSession } from '@components/Contexts/LHSessionContext'
import CoachActivityThread from '@components/CoachActivity/thread/CoachActivityThread'
import { CoachFace } from '@components/Hub/library'
import { getUriWithOrg } from '@services/config/config'
import { goalSetupApi, SETUP_PLAN_CARD, type GoalSetupAction, type GoalSetupView, type LaunchTemplate } from '@services/goals/launch'
import { goalsApi, goalsUrl, goalUrl, isGoalsKey } from '@services/goals/goals'

const pushButton = 'mt-4 h-12 w-full rounded-[14px] border-2 border-b-[5px] border-brand border-b-[color:color-mix(in_srgb,hsl(var(--brand))_70%,black)] bg-brand text-[13px] font-extrabold uppercase tracking-[0.08em] text-white hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50'

/** The plans that fit the new goal, to start from one or start blank. Looks good keeps the one picked. */
export function PlanPickCard({ plans, value, live, onKeep }: { plans: LaunchTemplate[]; value: unknown; live: boolean; onKeep?: (value: { template_uuid: string | null }) => Promise<void> }) { // eslint-disable-line no-unused-vars
  const kept = value && typeof value === 'object' && 'template_uuid' in value ? (value as { template_uuid: string | null }).template_uuid : null
  const [picked, setPicked] = React.useState<string | null>(kept)
  const [busy, setBusy] = React.useState(false)
  const choice = live ? picked : kept
  const options: Array<{ key: string | null; title: string; detail: string }> = [
    ...plans.map((plan) => ({ key: plan.template_uuid, title: plan.title, detail: tr('goals.setup.plan_size', '{{stages}} stages · {{steps}} steps', { stages: plan.stage_count, steps: plan.step_count }) })),
    { key: null, title: tr('goals.setup.start_blank', 'Start blank'), detail: tr('goals.setup.start_blank_detail', 'Shape it yourself, or with Coach') },
  ]
  const keep = async () => {
    if (!onKeep || busy) return
    setBusy(true)
    try { await onKeep({ template_uuid: picked }) } finally { setBusy(false) }
  }
  return <section aria-label={tr('goals.setup.plans', 'Plans to start from')} data-setup-card="plans" className={`rounded-[22px] border-2 bg-card p-3 ${live ? 'border-brand' : 'border-border'}`}>
    <div className="grid gap-2" role="radiogroup" aria-label={tr('goals.setup.plans', 'Plans to start from')}>
      {options.map((option) => {
        const on = choice === option.key
        return <button key={option.key || 'blank'} type="button" role="radio" aria-checked={on} disabled={!live} onClick={() => setPicked(option.key)}
          className={`flex items-center gap-3 rounded-2xl border-[1.5px] p-3 text-left transition-colors disabled:cursor-default ${on ? 'border-brand bg-brand-soft' : 'border-border bg-background enabled:hover:border-brand/60'}`}>
          <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${on ? 'bg-brand text-white' : 'bg-brand-soft text-brand-ink'}`}>{on ? <Check size={18} weight="bold" aria-hidden="true" /> : <Stack size={18} weight="bold" aria-hidden="true" />}</span>
          <span className="min-w-0"><span className="block text-[16px] font-bold leading-tight">{option.title}</span><span className="block text-[13px] text-muted-foreground">{option.detail}</span></span>
        </button>
      })}
    </div>
    {live ? <button type="button" onClick={() => void keep()} disabled={busy} className={pushButton}>{tr('goals.setup.looks_good', 'Looks good')}</button> : null}
  </section>
}

/**
 * Setting up a new goal (Henry, 2026-12-08): its own coach activity, outside any plan. Coach asks what it is, why it
 * matters, how big it feels, where they're starting and how it should help, then offers plans that fit. Anything can
 * be skipped, and the close button is Skip to my goal. Finishing makes the goal active and opens it.
 */
export default function GoalSetupThread({ orgslug, initial }: { orgslug: string; initial: GoalSetupView }) {
  const router = useRouter()
  const { mutate } = useSWRConfig()
  const session = useLHSession() as any
  const token: string | undefined = session?.data?.tokens?.access_token
  const [view, setView] = React.useState(initial)
  const [finishing, setFinishing] = React.useState(false)
  const goalUuid = initial.goal.goal_uuid

  const finish = async () => {
    setFinishing(true)
    try {
      await goalSetupApi.finish(goalUuid, token)
      // The goal page sends a draft back here: put the live goal and its list in the cache before opening it.
      await Promise.all([
        mutate(goalUrl(goalUuid), goalsApi.get(goalUuid, token), { revalidate: false }),
        mutate(goalsUrl('?include_finished=true'), goalsApi.list(token), { revalidate: false }),
      ]).catch(() => undefined)
      void mutate((key) => isGoalsKey(key))
      router.replace(getUriWithOrg(orgslug, `/plans/${encodeURIComponent(goalUuid)}`))
      router.refresh()
    } catch {
      setFinishing(false)
      toast.error(tr('goals.setup.finish_failed', 'Your goal couldn’t be saved. Try again.'))
    }
  }

  const act = async (body: GoalSetupAction, onEvent?: Dispatch<ThreadEvent>) => {
    const changed = await goalSetupApi.act(goalUuid, body, token, onEvent)
    setView(changed)
    return changed
  }

  if (finishing) return <div data-coach-fullscreen className="fixed inset-0 z-50 grid place-items-center bg-background" aria-busy="true"><CoachFace emote="cheer" size={88} /></div>
  return <div data-coach-fullscreen className="fixed inset-0 z-50 overflow-y-auto bg-background">
    <CoachActivityThread orgslug={orgslug} initial={initial} host={{
      perform: (body, onEvent) => act(body, onEvent),
      onFinished: () => void finish(),
      onClose: () => { void act({ action: 'wrap' }).then(() => finish()).catch(() => toast.error(tr('coach.activity.something_went_wrong', 'That didn’t go through. Try again.'))) },
      closeLabel: tr('goals.setup.skip_to_goal', 'Skip to my goal'),
      renderCard: ({ beatId, live, value, onKeep }) => beatId === SETUP_PLAN_CARD
        ? <PlanPickCard plans={view.cards.plans || []} value={value} live={live} onKeep={onKeep} /> : null,
    }} />
  </div>
}
