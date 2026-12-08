'use client'

import React from 'react'
import { useRouter } from 'next/navigation'
import { useSWRConfig } from 'swr'
import toast from 'react-hot-toast'
import { useLHSession } from '@components/Contexts/LHSessionContext'
import { ActivityPlayer, type ActivityRuntime, getActivityResult } from '@components/Learning/player/ActivityPlayer'
import { completeLearningPage, submitLearningResponse } from '@services/learning/learning'
import { goalActivityApi } from '@services/goals/activity'
import { isGoalsKey } from '@services/goals/goals'
import { getUriWithOrg } from '@services/config/config'
import { newResultHref } from '@components/Pages/Portfolio/v2/pathway/PathwayProfilerPage'

import { tr } from '@/lib/tr'
/** Whether an activity is the pathway profiler (C-8): the built-in activity, or an older one with its assessment block. */
const asksPathway = (activity: any) => activity?.settings?.builtin === 'pathway_profiler'
  || (activity?.pages || []).some((page: any) => (page?.content?.blocks || []).some((block: any) => block?.kind === 'assessment' && block?.content?.assessment === 'pathway_profiler'))

/** Plays an activity step; finishing it completes the step and returns to the goal. */
export default function GoalActivityPlayer({ orgslug, goalUuid, stepUuid, activity, initialRun }: { orgslug: string; goalUuid: string; stepUuid: string; activity: any; initialRun: any }) {
  const router = useRouter()
  const { mutate } = useSWRConfig()
  const session = useLHSession() as any
  const accessToken = session.data?.tokens?.access_token
  const runUuidRef = React.useRef<string | undefined>(initialRun?.run_uuid)
  const [retakeBaselineAttemptIds] = React.useState<Set<string>>(() => {
    const isRetake = getActivityResult(initialRun)?.status === 'failed'
    return new Set(isRetake ? (initialRun?.attempts || []).map((attempt: any) => attempt.attempt_uuid) : [])
  })
  const goalHref = getUriWithOrg(orgslug, `/plans/${encodeURIComponent(goalUuid)}`)

  const runtime = React.useMemo<ActivityRuntime>(() => ({
    start: async () => {
      const started = await goalActivityApi.start(goalUuid, stepUuid, accessToken)
      runUuidRef.current = started?.run?.run_uuid
      return started?.run
    },
    submit: (pageUuid, answer, button) => submitLearningResponse(runUuidRef.current || '', pageUuid, answer, accessToken, button),
    complete: (pageUuid, button) => completeLearningPage(runUuidRef.current || '', pageUuid, button ? { button } : {}, accessToken),
  }), [goalUuid, stepUuid, accessToken])

  const finish = (run: any) => {
    const grading = activity.settings?.grading || {}
    const result = getActivityResult(run)
    // An activity with an ending screen has already told them how it went.
    if (activity.settings?.design?.ending) { /* nothing more to say */ }
    else if (result?.status === 'pending') toast.success(tr('goals.goal_activity_player.activity_submitted_for_review', 'Activity submitted for review.'))
    // The last try's message never asks for another one (DEV-329): the best score counts.
    else if (result?.status === 'failed' && run?.navigation?.result?.tries_left === 0) toast.error(tr('goals.goal_activity_player.activity_finished_no_tries_left', 'Activity finished. No tries left, so your best score counts.'))
    else if (result?.status === 'failed') toast.error(grading.failure_message || tr('goals.goal_activity_player.activity_finished_review_your_answers', 'Activity finished. Review your answers and try again when you are ready.'))
    else toast.success(grading.success_message || tr('goals.goal_activity_player.step_done_nice_work', 'Step done. Nice work.'))
    void mutate((key) => isGoalsKey(key))
    // The pathway profiler opens the portfolio at its new result, with a way back to the plan (PN-80).
    if (result?.status !== 'failed' && asksPathway(activity)) { router.replace(newResultHref(orgslug, goalHref.replace(/^https?:\/\/[^/]+/, ''))); router.refresh(); return }
    router.replace(goalHref)
    router.refresh()
  }

  return <ActivityPlayer
    activity={activity}
    initialRun={initialRun}
    runtime={runtime}
    retakeBaselineAttemptIds={retakeBaselineAttemptIds}
    onClose={() => router.push(goalHref)}
    onFinish={finish}
    responseMediaOwner={{ type: 'user', id: Number(session?.data?.user?.id) }}
  />
}
