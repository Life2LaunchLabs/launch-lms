'use client'

import React from 'react'
import { RotateCcw } from 'lucide-react'
import toast from 'react-hot-toast'

import { useLHSession } from '@components/Contexts/LHSessionContext'
import { PathwayFlow, PathwayResult } from '@components/Pages/Portfolio/v2/pathway/PathwayFlow'
import { shownFrom } from '@components/Pages/Portfolio/v2/pathway/scoring'
import { getPathwayProfiler, savePlanningWorries, type PathwayProfiler, type ProfilerAnswers } from '@services/portfolio/records'

import { tr } from '@/lib/tr'

// The pathway profiler in a plan activity (C-8). What's hard about planning is saved privately right away, on its
// own (PN-81); only the answers go to the page, and finishing the activity writes the Pathway result to the
// portfolio and opens it there (PN-80).

// eslint-disable-next-line no-unused-vars
export function PathwayAssessment({ answer, setAnswer, setUnlocked }: { answer: any; setAnswer: (value: any) => void; setUnlocked: (value: boolean) => void }) {
  const session = useLHSession() as any
  const token = session?.data?.tokens?.access_token
  const [profiler, setProfiler] = React.useState<PathwayProfiler | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const saved = answer?.answers as ProfilerAnswers | undefined

  React.useEffect(() => {
    if (!token) return
    getPathwayProfiler(token).then((found) => setProfiler(found.profiler)).catch(() => setFailed(true))
  }, [token])
  React.useEffect(() => { setUnlocked(Boolean(saved)) }, [saved]) // eslint-disable-line react-hooks/exhaustive-deps

  if (failed) return <p className="text-sm font-semibold text-destructive">{tr('learning.assessment.could_not_load', 'This couldn’t load. Try again in a moment.')}</p>
  if (!profiler) return <div className="h-64 animate-pulse rounded-3xl bg-muted" />
  if (saved) return <PathwayResult profiler={profiler} shown={shownFrom(profiler, saved)}>
    <p className="text-sm font-semibold text-muted-foreground">{tr('learning.assessment.pathway_finish', 'Finish to save it to your portfolio under What I’m like.')}</p>
    <button type="button" onClick={() => setAnswer(null)} className="flex w-fit items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground">
      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />{tr('learning.assessment.start_over', 'Start over')}
    </button>
  </PathwayResult>
  return <PathwayFlow profiler={profiler} busy={busy} onDone={async (answers, worries) => {
    if (!token) return
    setBusy(true)
    try {
      await savePlanningWorries(worries, token)
      setAnswer({ answers })
    } catch (error: any) { toast.error(error?.message || tr('portfolio.pathway.could_not_save', 'Could not save your answers')) } finally { setBusy(false) }
  }} />
}
