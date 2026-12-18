'use client'

import { useState } from 'react'
import useSWR from 'swr'
import toast from 'react-hot-toast'
import { Button } from '@components/ui/button'
import { getUriWithOrg } from '@services/config/config'
import { sandboxApi, type SandboxPlace, type SandboxScenario as Scenario, type SandboxView } from '@services/coach/sandbox'
import { sandboxLink } from '@services/coach/sandboxPaths'
import { demoAvatarUrl } from '@services/demo/demo'
import { cn } from '@/lib/utils'
import { Lines, Loading, PanelHead, Pill, Problem, card, quiet, sectionTitle } from './parts'
import { useSandboxState } from './sandboxStore'

const FACTS_LIMIT = 7000
const count = (value: number) => value.toLocaleString()
const shortName = (first: string, last: string) => `${first}${last ? ` ${last[0]}.` : ''}`.trim() || 'The learner'

function Portrait({ src, first, last }: { src: string | null; first: string; last: string }) {
  if (src) return <img src={src} alt="" className="h-11 w-11 shrink-0 rounded-full object-cover" />
  return <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-muted text-sm font-bold text-foreground">{`${first[0] || ''}${last[0] || ''}`.toUpperCase() || '?'}</span>
}

/** Where the learner is now, as the Context card names it. */
function currentPlace(data: Scenario): { title: string; kind: string } {
  const path = data.context.page_path || ''
  const activity = data.places.find((place) => place.path && path.endsWith(place.path.replace(/^\/orgs\/[^/]+/, '')))
  if (activity && activity.kind === 'activity') return { title: activity.title, kind: 'Coach activity' }
  // Welcome takes the whole screen outside the app frame, so it publishes no page; the address names it.
  const here = typeof window === 'undefined' ? '' : window.location.pathname
  if (/\/first-phase(\/|$)/.test(path) || /\/first-phase(\/|$)/.test(here)) return { title: 'Welcome', kind: 'Coach activity' }
  if (/\/plans\/[^/]+\/launch(\/|$)/.test(path)) return { title: 'Start a goal', kind: 'Coach activity' }
  return { title: data.context.page_title || 'This page', kind: /\/plans\/[^/]+/.test(path) ? 'Goal page' : 'App page' }
}

/** Scenario (CO-10 R5, DEV-381 E1/F2): who the learner is and what Coach knows, then where they are and what Coach sees. */
export default function SandboxScenario({ view }: { view: SandboxView }) {
  const { surface } = useSandboxState()
  const [panel, setPanel] = useState<'who' | 'context' | null>(null)
  const scenario = useSWR(['coach-sandbox-scenario', surface], () => sandboxApi.scenario(surface))
  const data = scenario.data

  if (scenario.error) return <Problem>{(scenario.error as Error).message}</Problem>
  if (!data) return <Loading>Reading the scenario…</Loading>
  const { learner, context } = data
  const name = shortName(learner.first_name, learner.last_name)
  const person = view.cast.find((item) => item.user_id === view.learner_user_id)
  const place = currentPlace(data)

  if (panel === 'who') return <WhoPanel view={view} onBack={() => setPanel(null)} />
  if (panel === 'context') return <ContextPanel data={data} name={learner.first_name || 'the learner'} here={place.title} orgSlug={view.main_org_slug} onBack={() => setPanel(null)} />

  return <div className="space-y-4">
    <section className={card} aria-label="Learner">
      <div className="flex items-center gap-3 p-4">
        <Portrait src={demoAvatarUrl(learner.checkpoint_id, { user_id: Number(learner.user_id), has_avatar: Boolean(learner.avatar_image) })} first={learner.first_name} last={learner.last_name} />
        <div className="min-w-0 flex-1"><p className="truncate text-[15px] font-bold text-foreground">{name}</p><p className="truncate text-xs text-muted-foreground">{person?.new_learner ? 'Fresh copy · never signed in' : `Demo user${person?.role_line ? ` · ${person.role_line}` : ''}`}</p></div>
        <Button type="button" variant="outline" size="sm" className="h-9 px-4 text-[13px] font-semibold" onClick={() => setPanel('who')}>Change</Button>
      </div>
      <div className="space-y-2.5 border-t border-border p-4">
        <h3 className="text-xs text-muted-foreground">What Coach knows about {learner.first_name || 'them'}</h3>
        <Lines lines={learner.knows_lines} />
        <p className={cn(quiet, learner.knows_chars > learner.knows_limit && 'text-destructive')}>{count(learner.knows_chars)} of {count(learner.knows_limit)} characters</p>
      </div>
    </section>

    <h3 className={sectionTitle}>Context</h3>
    <section className={card} aria-label="Context">
      <div className="flex items-center gap-3 p-4">
        <p className="min-w-0 flex-1 text-[15px] font-bold leading-5 text-foreground">{place.title}</p>
        <span className="shrink-0 text-xs text-muted-foreground">{place.kind}</span>
        <Button type="button" variant="outline" size="sm" className="h-9 px-4 text-[13px] font-semibold" onClick={() => setPanel('context')}>Change</Button>
      </div>
      <div className="space-y-2.5 border-t border-border p-4" aria-label="What Coach sees">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs text-muted-foreground">What Coach sees</h4>
          {context.status === 'ready' ? <Pill tone="good">Can read it</Pill> : <Pill tone="quiet">Not set up</Pill>}
        </div>
        {context.status === 'ready' ? <>
          <Lines lines={context.facts_lines} />
          <p className={quiet}>{count(context.facts_chars)} of {count(FACTS_LIMIT)} characters</p>
        </> : <p className="text-[13px] text-foreground">Coach can’t read this page yet, so it only gets the page’s name.</p>}
      </div>
    </section>
    <p className={quiet}>Follows {learner.first_name || 'the learner'} as you click around the app.</p>
  </div>
}

/** Who (the user card's Change): the cast; picking one starts the sandbox again as them. */
function WhoPanel({ view, onBack }: { view: SandboxView; onBack: () => void }) {
  return <div>
    <PanelHead title="Who" onBack={onBack} />
    <ul className={cn(card, 'divide-y divide-border overflow-hidden')} aria-label="Demo learners">
      {view.cast.map((person) => {
        const here = person.user_id === view.learner_user_id
        return <li key={person.handle}><button type="button" disabled={here} onClick={() => window.location.assign(sandboxLink(view.agent.agent_uuid, person.handle))}
          className={cn('flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-raised disabled:cursor-default', here && 'bg-muted')}>
          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-foreground">{person.first_name} {person.last_name}</span>
            <span className="block truncate text-xs text-muted-foreground">{person.new_learner ? 'Just signed up' : person.role_line || `${person.goal_count} goals`}</span></span>
          {here ? <Pill tone="quiet">Now</Pill> : person.new_learner ? <Pill tone="testing">New user</Pill> : null}
        </button></li>
      })}
    </ul>
    <p className={cn(quiet, 'mt-3')}>Picking someone starts a fresh copy of them.</p>
  </div>
}

/** Context (DEV-381 E3/E4): app pages, then the Coach activities this learner can do. */
function ContextPanel({ data, name, here, orgSlug, onBack }: { data: Scenario; name: string; here: string; orgSlug: string; onBack: () => void }) {
  const [busy, setBusy] = useState('')
  const pages = data.places.filter((place) => place.kind === 'page')
  const activities = data.places.filter((place) => place.kind === 'activity')
  const where = data.context.page_title || here

  async function pick(place: SandboxPlace) {
    setBusy(place.key)
    try {
      const path = place.action ? (await sandboxApi.openPlace(place.action)).path : place.path?.startsWith('/orgs/') ? place.path : getUriWithOrg(orgSlug, place.path || '/')
      window.location.assign(path)
    } catch (failure) { toast.error((failure as Error).message || 'Couldn’t open that.'); setBusy('') }
  }
  const row = (place: SandboxPlace) => <li key={place.key}><button type="button" disabled={Boolean(busy)} onClick={() => void pick(place)}
    className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-raised disabled:opacity-60">
    <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-foreground">{place.title}</span><span className="block truncate text-xs text-muted-foreground">{busy === place.key ? 'Opening…' : place.detail}</span></span>
    {place.done && place.again ? <Pill tone="quiet">{place.again}</Pill> : null}
  </button></li>

  return <div>
    <PanelHead title="Context" onBack={onBack} />
    <h3 className={cn(sectionTitle, 'mb-2')}>App pages</h3>
    <ul className={cn(card, 'divide-y divide-border overflow-hidden')} aria-label="App pages">
      <li><button type="button" onClick={onBack} aria-current="true" className="flex w-full items-center gap-3 bg-muted px-4 py-3 text-left">
        <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-foreground">Where {name} is now</span><span className="block truncate text-xs text-muted-foreground">{where}</span></span>
        <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-[var(--org-primary-color,hsl(var(--brand)))]" />
      </button></li>
      {pages.map(row)}
    </ul>
    <h3 className={cn(sectionTitle, 'mb-2 mt-4')}>Coach activities</h3>
    <ul className={cn(card, 'divide-y divide-border overflow-hidden')} aria-label="Coach activities">{activities.map(row)}</ul>
    <p className={cn(quiet, 'mt-3')}>Picking a Coach activity opens it full screen for {name}.</p>
  </div>
}
