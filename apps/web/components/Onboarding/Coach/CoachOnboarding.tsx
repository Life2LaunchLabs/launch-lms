'use client'

import React, { type Dispatch } from 'react'
import type { ThreadEvent } from '@services/coach/activityThread'
import { useRouter, useSearchParams } from 'next/navigation'
import { mutate as refresh } from 'swr'
import { toast } from 'react-hot-toast'
import { tr } from '@/lib/tr'
import { useLHSession } from '@components/Contexts/LHSessionContext'
import { useOrg } from '@components/Contexts/OrgContext'
import CoachActivityThread from '@components/CoachActivity/thread/CoachActivityThread'
import { CoachFace } from '@components/Hub/library'
import { getUriWithOrg, routePaths } from '@services/config/config'
import { lifeUrl } from '@services/life/life'
import type { CoachOnboardingResult } from '@services/onboarding/coach'
import { PHASE_CARD, PLAN_CARD, welcomeApi, type WelcomeAction, type WelcomeView } from '@services/onboarding/welcome'
import { PhaseCard, PlanCard } from './WelcomeCards'

/** Where to go once Welcome is done: an invitation the learner came from wins, otherwise their new phase (Henry, 2026-12-08). */
export function landingPath(orgSlug: string, result: Pick<CoachOnboardingResult, 'phase_id'>, next: string | null): string {
  if (next && next.startsWith('/') && !next.startsWith('//') && next.includes('/invitation')) return next
  return getUriWithOrg(orgSlug, result.phase_id ? routePaths.org.phase(result.phase_id) : routePaths.org.plans())
}

/**
 * Welcome (GS-1): a new learner's first minutes, as one coach activity thread played outside any plan (CH-01 to
 * CH-09). Coach asks what to call them and where they are in life, then their current phase comes down as a card to
 * keep or change; then the biggest thing on their mind, and the starter plan it leads to as a card to keep or swap.
 * Moments between say why. Every question takes a typed answer and can be skipped; the cards can't, since nothing
 * about them is assumed. Finishing makes the phase and plan and lands on the phase page.
 */
export default function CoachOnboarding() {
  const router = useRouter()
  const params = useSearchParams()
  const org = useOrg() as any
  const session = useLHSession() as any
  const token: string | undefined = session?.data?.tokens?.access_token
  const [view, setView] = React.useState<WelcomeView | null>(null)
  const [finishing, setFinishing] = React.useState(false)
  const next = params.get('next')

  const finish = async () => {
    setFinishing(true)
    try {
      const saved = await welcomeApi.finish(token || '')
      await refresh(lifeUrl('/plan'))
      router.replace(landingPath(org?.slug || '', saved, next))
    } catch {
      setFinishing(false)
      toast.error(tr('coach_onboarding.finish_failed', 'Coach couldn’t save that. Try again.'))
    }
  }

  React.useEffect(() => {
    if (!token) return
    welcomeApi.get(token).then((loaded) => {
      // Someone who already has a phase is past Welcome.
      if (loaded.welcomed) { router.replace(next && next.startsWith('/') && !next.startsWith('//') ? next : getUriWithOrg(org?.slug, routePaths.org.plans())); return }
      setView(loaded)
      if (loaded.state?.finished) void finish()  // finished before, but saving didn't go through
    }).catch(() => toast.error(tr('coach_onboarding.load_failed', 'Coach couldn’t load. Try again in a moment.')))
  }, [token]) // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (body: WelcomeAction, onEvent?: Dispatch<ThreadEvent>) => {
    const changed = await welcomeApi.act(body, token || '', onEvent)
    setView(changed)
    return changed
  }

  if (!view || !token || finishing) {
    return <div data-coach-fullscreen className="fixed inset-0 z-50 grid place-items-center bg-background" aria-busy="true"><CoachFace emote={finishing ? 'cheer' : 'idle'} size={88} /></div>
  }
  return <div data-coach-fullscreen className="fixed inset-0 z-50 overflow-y-auto bg-background">
    <CoachActivityThread orgslug={org?.slug || ''} initial={view} host={{
      perform: (body, onEvent) => act(body, onEvent),
      onFinished: () => void finish(),
      // Skip the rest: on to the phase and plan cards, which are always shown.
      onClose: () => { void act({ action: 'wrap' }).then((wrapped) => { if (wrapped.state?.finished) void finish() }).catch(() => toast.error(tr('coach.activity.something_went_wrong', 'That didn’t go through. Try again.'))) },
      closeLabel: tr('coach_onboarding.close', 'Skip the rest'),
      renderCard: ({ beatId, live, value, onKeep }) => beatId === PHASE_CARD
        ? <PhaseCard suggested={view.cards.phase} value={value} live={live} onKeep={onKeep} />
        : beatId === PLAN_CARD ? <PlanCard suggested={view.cards.plan} value={value} live={live} token={token} onKeep={onKeep} /> : null,
    }} />
  </div>
}
