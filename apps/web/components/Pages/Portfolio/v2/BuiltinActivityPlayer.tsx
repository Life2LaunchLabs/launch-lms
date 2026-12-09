'use client'

import React from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'

import { useLHSession } from '@components/Contexts/LHSessionContext'
import { ActivityPlayer, type ActivityRuntime } from '@components/Learning/player/ActivityPlayer'
import { completeLearningPage, submitLearningResponse } from '@services/learning/learning'
import { getUriWithOrg } from '@services/config/config'
import { startBuiltinActivity, type BuiltinActivityKey } from '@services/portfolio/records'

import { tr } from '@/lib/tr'

// A built-in activity taken from the portfolio (C-7, C-8): the same activity, page by page, that a plan's step
// plays. Finishing it saves the result to What I'm like on the server, as finishing the plan step does.

export function BuiltinActivityPlayer({ kind, onClose, onFinish }: { kind: BuiltinActivityKey; onClose: () => void; onFinish: () => void }) {
  const session = useLHSession() as any
  const token = session?.data?.tokens?.access_token
  const [started, setStarted] = React.useState<{ activity: any; run: any } | null>(null)
  const runUuid = React.useRef<string>('')

  React.useEffect(() => {
    if (!token) return
    startBuiltinActivity(kind, token).then((found) => { runUuid.current = found.run?.run_uuid || ''; setStarted(found) })
      .catch((error) => { toast.error(error?.message || tr('portfolio.builtin.could_not_start', 'Could not start this. Try again in a moment.')); onClose() })
  }, [kind, token]) // eslint-disable-line react-hooks/exhaustive-deps

  const runtime = React.useMemo<ActivityRuntime>(() => ({
    submit: (pageUuid, answer, button) => submitLearningResponse(runUuid.current, pageUuid, answer, token, button),
    complete: (pageUuid, button) => completeLearningPage(runUuid.current, pageUuid, button ? { button } : {}, token),
  }), [token])

  if (!started) return <div className="h-64 animate-pulse rounded-3xl bg-muted" />
  return <ActivityPlayer activity={started.activity} initialRun={started.run} runtime={runtime} onClose={onClose} onFinish={() => onFinish()}
    responseMediaOwner={{ type: 'user', id: Number(session?.data?.user?.id) }} />
}

const PAGES: Record<BuiltinActivityKey, string> = { pathway_profiler: '/portfolio/pathway', interest_quiz: '/portfolio/interests', picture_sort: '/portfolio/picture-sort' }
/** Where the portfolio sends a learner to take a built-in: its own focused page, like a plan's activity step. */
export const takeHref = (orgslug: string, kind: BuiltinActivityKey) => getUriWithOrg(orgslug, `${PAGES[kind]}/take`)

/** The focused page: closing goes back to the portfolio page it came from; finishing shows the saved result. */
export function BuiltinActivityRoute({ orgslug, kind }: { orgslug: string; kind: BuiltinActivityKey }) {
  const router = useRouter()
  const back = getUriWithOrg(orgslug, PAGES[kind])
  const done = kind === 'pathway_profiler' ? getUriWithOrg(orgslug, '/portfolio/results?new=pathway') : back
  return <BuiltinActivityPlayer kind={kind} onClose={() => router.push(back)} onFinish={() => { router.replace(done); router.refresh() }} />
}
