'use client'

import React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Compass, RotateCcw } from 'lucide-react'
import toast from 'react-hot-toast'

import { useLHSession } from '@components/Contexts/LHSessionContext'
import { Button } from '@components/ui/button'
import { getUriWithOrg } from '@services/config/config'
import { getPathwayProfiler, type PathwayProfiler } from '@services/portfolio/records'
import { DetailHeader } from '../PortfolioDetail'
import { PathwayResult } from './PathwayFlow'
import { takeHref } from '../BuiltinActivityPlayer'
import type { PathwayShown } from './scoring'

import { tr } from '@/lib/tr'
// The pathway profiler on its own, from the portfolio (C-8). A learner who has a result sees it with Keep it or
// Take it again (PN-79). Taking it plays the same activity a plan's step does, page by page; finishing saves the
// result to What I'm like (and the worries privately, on their own page) and opens it there.

export const pathwayHref = (orgslug: string) => getUriWithOrg(orgslug, '/portfolio/pathway')
export const newResultHref = (orgslug: string, back?: string) => getUriWithOrg(orgslug, `/portfolio/results?new=pathway${back ? `&back=${encodeURIComponent(back)}` : ''}`)

export const shownFromResult = (data: Record<string, any> | undefined | null): PathwayShown => ({ pathway: data?.pathway ?? null, also: data?.also ?? null, scores: data?.scores || {}, top_cards: data?.top_cards || [] })

export function PathwayProfilerPage({ orgslug }: { orgslug: string }) {
  const session = useLHSession() as any
  const token = session?.data?.tokens?.access_token
  const [profiler, setProfiler] = React.useState<PathwayProfiler | null>(null)
  const [taken, setTaken] = React.useState<any | null>(null)
  const router = useRouter()
  const [mode, setMode] = React.useState<'loading' | 'kept'>('loading')

  React.useEffect(() => {
    if (!token) return
    getPathwayProfiler(token).then((found) => {
      setProfiler(found.profiler)
      setTaken(found.taken)
      // No result yet: straight into the activity.
      if (found.taken) setMode('kept'); else router.replace(takeHref(orgslug, 'pathway_profiler'))
    }).catch((error) => toast.error(error?.message || tr('portfolio.pathway.could_not_load', 'Could not load the pathway profiler')))
  }, [token]) // eslint-disable-line react-hooks/exhaustive-deps

  return <main className="min-h-screen bg-background pb-24 text-foreground" data-portfolio-v2="pathway">
    <div className="mx-auto max-w-[760px] px-4 pt-4 sm:px-6 sm:pt-6">
      <DetailHeader href={getUriWithOrg(orgslug, '/portfolio/results')} owner color="violet" icon={Compass} title={tr('portfolio.pathway.title', 'Your pathway')} />
      {mode === 'loading' || !profiler ? <div className="h-64 animate-pulse rounded-3xl bg-muted" />
        : <PathwayResult profiler={profiler} shown={shownFromResult(taken?.data)}>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="brand" size="lg" className="w-full sm:w-auto"><Link href={getUriWithOrg(orgslug, '/portfolio/results')}>{tr('portfolio.pathway.keep_it', 'Keep it')}</Link></Button>
            <Button type="button" variant="surface" size="lg" className="w-full sm:w-auto" onClick={() => router.push(takeHref(orgslug, 'pathway_profiler'))}><RotateCcw className="h-4 w-4" aria-hidden="true" />{tr('portfolio.pathway.take_again', 'Take it again')}</Button>
          </div>
        </PathwayResult>}
    </div>
  </main>
}
