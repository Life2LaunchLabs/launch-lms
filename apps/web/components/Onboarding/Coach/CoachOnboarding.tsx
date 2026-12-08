'use client'

import React from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { mutate as refresh } from 'swr'
import { toast } from 'react-hot-toast'
import { tr } from '@/lib/tr'
import { greetingName, firstNameOf } from '@/lib/names'
import { useLHSession } from '@components/Contexts/LHSessionContext'
import { useOrg } from '@components/Contexts/OrgContext'
import CoachActivityThread from '@components/CoachActivity/thread/CoachActivityThread'
import { CoachFace } from '@components/Hub/library'
import { getUriWithOrg, routePaths } from '@services/config/config'
import { lifeUrl } from '@services/life/life'
import type { CoachOnboardingResult } from '@services/onboarding/coach'
import { welcomeApi, type WelcomeAction, type WelcomeEnding as Ending, type WelcomeFinish, type WelcomeView } from '@services/onboarding/welcome'
import WelcomeEnding from './WelcomeEnding'

/** Where to go once onboarding is done: an invitation the learner came from wins, otherwise their new plan or phase. */
export function landingPath(orgSlug: string, result: Pick<CoachOnboardingResult, 'goal_uuid' | 'phase_id'>, next: string | null): string {
  if (next && next.startsWith('/') && !next.startsWith('//') && next.includes('/invitation')) return next
  if (result.goal_uuid) return getUriWithOrg(orgSlug, routePaths.org.plan(result.goal_uuid))
  return getUriWithOrg(orgSlug, result.phase_id ? routePaths.org.phase(result.phase_id) : routePaths.org.plans())
}

export function planLine(name: string, result: CoachOnboardingResult): string {
  if (!result.phase_key) {
    return result.plan_preview
      ? tr('coach_onboarding.plan_skipped', 'No problem{{comma}}{{name}}. Here’s a plan for looking around. It lives in {{phase}} until you pick a phase.', { comma: name ? ', ' : '', name, phase: result.phase_title })
      : tr('coach_onboarding.phase_only_skipped', 'No problem{{comma}}{{name}}. Your first phase is {{phase}}. You can rename it or change it any time.', { comma: name ? ', ' : '', name, phase: result.phase_title })
  }
  return result.plan_preview
    ? tr('coach_onboarding.plan_ready', 'Here’s your first plan. It lives in {{phase}}, your first phase. Want to start?', { phase: result.phase_title })
    : tr('coach_onboarding.phase_ready', 'Your first phase, {{phase}}, is ready. Let’s take a look.', { phase: result.phase_title })
}

/**
 * Welcome (GS-1): a new learner's first minutes, as one coach activity thread played outside any plan (CH-01 to
 * CH-09). Coach asks what to call them, where they are in life and the biggest thing on their mind; every question
 * offers choices, takes a typed answer, and can be skipped, and anything else they type gets an answer. They can
 * scroll back and open the gallery like any coach activity. It ends on their first phase, shown to keep or change,
 * with the starter plan placed in it; that plan's Welcome step is already done.
 */
export default function CoachOnboarding() {
  const router = useRouter()
  const params = useSearchParams()
  const org = useOrg() as any
  const session = useLHSession() as any
  const token: string | undefined = session?.data?.tokens?.access_token
  const [view, setView] = React.useState<WelcomeView | null>(null)
  const [ending, setEnding] = React.useState<Ending | null>(null)
  const next = params.get('next')

  React.useEffect(() => {
    if (!token) return
    welcomeApi.get(token).then((loaded) => {
      // Someone who already has a phase is past Welcome.
      if (loaded.welcomed) { router.replace(next && next.startsWith('/') && !next.startsWith('//') ? next : getUriWithOrg(org?.slug, routePaths.org.plans())); return }
      setView(loaded)
      setEnding(loaded.ending)
    }).catch(() => toast.error(tr('coach_onboarding.load_failed', 'Coach couldn’t load. Try again in a moment.')))
  }, [token]) // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (body: WelcomeAction) => {
    const changed = await welcomeApi.act(body, token || '')
    setView(changed)
    return changed
  }

  const finish = async (body: WelcomeFinish) => {
    try {
      const saved = await welcomeApi.finish(body, token || '')
      await refresh(lifeUrl('/plan'))
      router.replace(landingPath(org?.slug || '', saved, next))
    } catch {
      toast.error(tr('coach_onboarding.finish_failed', 'Coach couldn’t save that. Try again.'))
    }
  }

  if (!view || !token) {
    return <div className="fixed inset-0 z-50 grid place-items-center bg-background" aria-busy="true"><CoachFace emote="idle" size={88} /></div>
  }
  const name = firstNameOf(typeof view.state?.answers?.name === 'string' ? view.state.answers.name : '') || greetingName(session?.data?.user)
  if (ending) {
    return <WelcomeEnding ending={ending} token={token} line={(result) => planLine(name, result)} onDone={finish}
      onChange={() => { void act({ action: 'reopen' }).then(() => setEnding(null)).catch(() => toast.error(tr('coach.activity.something_went_wrong', 'That didn’t go through. Try again.'))) }} />
  }
  return <div className="fixed inset-0 z-50 overflow-y-auto bg-background">
    <CoachActivityThread key={view.state?.finished ? 'done' : 'live'} orgslug={org?.slug || ''} initial={view} host={{
      perform: (body) => act(body),
      onFinished: (finished) => setEnding((finished as WelcomeView).ending),
      onClose: () => { void act({ action: 'wrap' }).then((wrapped) => setEnding(wrapped.ending)).catch(() => toast.error(tr('coach.activity.something_went_wrong', 'That didn’t go through. Try again.'))) },
      closeLabel: tr('coach_onboarding.close', 'Skip the rest and finish'),
    }} />
  </div>
}
