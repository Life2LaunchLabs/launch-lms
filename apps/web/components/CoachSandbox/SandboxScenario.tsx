'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { Eye, EyeOff, FileText, MessageCircle } from 'lucide-react'
import { Button } from '@components/ui/button'
import { getUriWithOrg } from '@services/config/config'
import { sandboxApi, type SandboxPlace, type SandboxView } from '@services/coach/sandbox'
import { sandboxLink } from '@services/coach/sandboxPaths'
import { useSandboxState } from './sandboxStore'

export const card = 'rounded-xl border bg-card p-3'
export const cardTitle = 'text-[11px] font-bold uppercase tracking-wide text-muted-foreground'

function Initials({ first, last }: { first: string; last: string }) {
  return <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200">{`${first[0] || ''}${last[0] || ''}`.toUpperCase() || '?'}</span>
}

/** Scenario (CO-10 R5): who the learner is, what Coach knows about them, where they are and what Coach sees there. */
export default function SandboxScenario({ view }: { view: SandboxView }) {
  const { surface } = useSandboxState()
  const [picking, setPicking] = useState<'learner' | 'place' | null>(null)
  const scenario = useSWR(['coach-sandbox-scenario', surface], () => sandboxApi.scenario(surface))
  const data = scenario.data
  const go = (place: SandboxPlace) => window.location.assign(getUriWithOrg(view.main_org_slug, place.path))

  if (scenario.error) return <p role="alert" className="text-sm text-red-600">{(scenario.error as Error).message}</p>
  if (!data) return <p role="status" className="text-sm text-muted-foreground">Reading the scenario…</p>
  const { learner, context } = data
  const place = data.places.find((item) => item.path !== '/' && context.page_path?.endsWith(item.path)) || { kind: 'page', title: context.page_title || 'This page', detail: context.page_path || '', path: context.page_path || '/' }

  return <div className="space-y-3">
    <section className={card} aria-label="Learner">
      <div className="flex items-center gap-3">
        <Initials first={learner.first_name} last={learner.last_name} />
        <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{learner.first_name} {learner.last_name}</p><p className={cardTitle}>Demo learner</p></div>
        <Button type="button" variant="outline" size="sm" aria-expanded={picking === 'learner'} onClick={() => setPicking(picking === 'learner' ? null : 'learner')}>Change</Button>
      </div>
      {picking === 'learner' ? <ul className="mt-3 space-y-1">
        {view.cast.map((person) => <li key={person.handle}>
          <button type="button" disabled={person.user_id === view.learner_user_id} onClick={() => window.location.assign(sandboxLink(view.agent.agent_uuid, person.handle))}
            className="w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-muted disabled:opacity-50">
            <span className="font-semibold">{person.first_name} {person.last_name}</span><span className="block text-xs text-muted-foreground">{person.role_line || (person.new_learner ? 'Just signed up' : '')}</span>
          </button>
        </li>)}
      </ul> : null}
      <div className="mt-3">
        <div className="flex items-baseline justify-between gap-2"><h3 className={cardTitle}>What Coach knows about {learner.first_name || 'them'}</h3>
          <span className={`text-[11px] tabular-nums ${learner.knows_chars > learner.knows_limit ? 'text-amber-700 dark:text-amber-300' : 'text-muted-foreground'}`}>{learner.knows_chars.toLocaleString()} / {learner.knows_limit.toLocaleString()}</span></div>
        <pre className="mt-1 max-h-48 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-muted/60 p-2 font-sans text-xs leading-5">{learner.knows || 'Nothing yet.'}</pre>
      </div>
    </section>

    <section className={card} aria-label="Context">
      <div className="flex items-center gap-3">
        <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted">{place.kind === 'activity' ? <MessageCircle className="h-4 w-4" /> : <FileText className="h-4 w-4" />}</span>
        <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{place.title}</p><p className={cardTitle}>{place.kind === 'activity' ? 'Coach activity' : 'App page'}</p></div>
        <Button type="button" variant="outline" size="sm" aria-expanded={picking === 'place'} onClick={() => setPicking(picking === 'place' ? null : 'place')}>Change</Button>
      </div>
      {picking === 'place' ? <ul className="mt-3 space-y-1">
        {data.places.map((item) => <li key={item.path}><button type="button" onClick={() => go(item)} className="w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-muted">
          <span className="font-semibold">{item.title}</span><span className="block text-xs text-muted-foreground">{item.kind === 'activity' ? `Activity · ${item.detail}` : item.detail}</span>
        </button></li>)}
      </ul> : null}
    </section>

    <section className={card} aria-label="What Coach sees">
      <div className="flex items-center justify-between gap-2">
        <h3 className={cardTitle}>What Coach sees</h3>
        {context.status === 'ready'
          ? <span className="flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"><Eye aria-hidden className="h-3 w-3" />Can read it</span>
          : <span className="flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground"><EyeOff aria-hidden className="h-3 w-3" />Not set up</span>}
      </div>
      {context.status === 'ready' ? <>
        <p className="mt-2 text-[11px] text-muted-foreground">{context.facts_chars.toLocaleString()} characters sent with each message</p>
        <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted/60 p-2 text-[11px] leading-4">{context.facts}</pre>
      </> : <p className="mt-2 text-xs text-muted-foreground">Coach can't read this page yet, so it only gets the page's name.</p>}
    </section>
  </div>
}
