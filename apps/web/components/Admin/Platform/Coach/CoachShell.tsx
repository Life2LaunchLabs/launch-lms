'use client'

import Link from 'next/link'
import React from 'react'
import useSWR from 'swr'
import { ArrowLeft } from 'lucide-react'
import PlatformShell from '@components/Admin/Platform/PlatformShell'
import { useLHSession } from '@components/Contexts/LHSessionContext'
import { useOrg } from '@components/Contexts/OrgContext'
import { getUriWithOrg, routePaths } from '@services/config/config'
import { COACH_POLICY_PATH, coachAgentApi, type CoachPolicy } from '@services/coach/admin'

/** Platform › Coach (CO-9 R3): Agents, Routines and Tests. Releases is no longer a tab; each agent has versions. */
export type CoachTab = 'agents' | 'routines' | 'tests'

const TABS: { id: CoachTab; label: string; path: string }[] = [
  { id: 'agents', label: 'Agents', path: '' },
  { id: 'routines', label: 'Routines', path: '/routines' },
  { id: 'tests', label: 'Tests', path: '/tests' },
]

/** The agent the page acts on (CO-9). With none, calls act on the live agent. */
const CoachAgentContext = React.createContext<string | null>(null)

export function CoachAgentScope({ agent, children }: { agent: string; children: React.ReactNode }) {
  return <CoachAgentContext.Provider value={agent}>{children}</CoachAgentContext.Provider>
}

export function useCoachToken(): string | undefined {
  const session = useLHSession() as any
  return session?.data?.tokens?.access_token
}

/** Coach as the agent in scope shows it: its unsaved changes plus what is platform-wide. `api` acts on that agent. */
export function useCoachPolicy() {
  const token = useCoachToken()
  const agent = React.useContext(CoachAgentContext)
  const api = React.useMemo(() => coachAgentApi(agent), [agent])
  const result = useSWR<CoachPolicy>(token ? [COACH_POLICY_PATH, agent || 'live', token] : null, () => api.get(token))
  return { ...result, token, agent, api }
}

export function useCoachHref() {
  const org = useOrg() as { slug?: string } | undefined
  return (path: string) => (org?.slug ? getUriWithOrg(org.slug, path) : path)
}

// eslint-disable-next-line no-unused-vars
type PolicyView = (policy: CoachPolicy) => React.ReactNode

export default function CoachShell({ active, children, actions }: { active: CoachTab; children: PolicyView; actions?: React.ReactNode }) {
  const { data, error } = useCoachPolicy()
  const href = useCoachHref()
  const base = routePaths.owner.platform.coach()

  return (
    <PlatformShell title="Coach" activeSection="coach">
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-black text-gray-950">Coach</h1>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-gray-600">Coach is a set of agents. Learners talk to the live one; build and try others without touching it.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {data ? <CoachStatus policy={data} /> : null}
            {actions}
          </div>
        </div>
        <nav aria-label="Coach" className="flex gap-1 overflow-x-auto border-b">
          {TABS.map((tab) => (
            <Link key={tab.id} href={href(`${base}${tab.path}`)} aria-current={active === tab.id ? 'page' : undefined} className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-semibold ${active === tab.id ? 'border-gray-950 text-gray-950' : 'border-transparent text-gray-500 hover:text-gray-950'}`}>{tab.label}</Link>
          ))}
        </nav>
        <PolicyState error={error} data={data}>{children}</PolicyState>
      </div>
    </PlatformShell>
  )
}

/** One agent's pages: a back link, then the agent page or one of its sections. Calls act on this agent. */
export function CoachAgentShell({ agent, back, children }: { agent: string; back: { label: string; href: string }; children: PolicyView }) {
  return (
    <PlatformShell title="Coach" activeSection="coach">
      <CoachAgentScope agent={agent}>
        <div className="mx-auto w-full max-w-5xl space-y-5">
          <Link href={back.href} className="inline-flex items-center gap-1.5 text-sm font-semibold text-gray-600 hover:text-gray-950"><ArrowLeft size={15} aria-hidden="true" />{back.label}</Link>
          <AgentPolicy>{children}</AgentPolicy>
        </div>
      </CoachAgentScope>
    </PlatformShell>
  )
}

function AgentPolicy({ children }: { children: PolicyView }) {
  const { data, error } = useCoachPolicy()
  return <PolicyState error={error} data={data}>{children}</PolicyState>
}

function PolicyState({ error, data, children }: { error: unknown; data?: CoachPolicy; children: PolicyView }) {
  if (error) return <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">Coach could not be loaded. {(error as Error).message}</p>
  if (!data) return <p role="status" className="text-sm text-gray-500">Loading Coach…</p>
  return <>{children(data)}</>
}

function CoachStatus({ policy }: { policy: CoachPolicy }) {
  const on = policy.enabled
  return (
    <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-bold ${on ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-200 text-gray-700'}`}>
      <span className={`h-2 w-2 rounded-full ${on ? 'bg-emerald-600' : 'bg-gray-500'}`} aria-hidden="true" />
      {on ? 'Coach is on' : 'Coach is off'}
    </span>
  )
}

export const STATUS_PILL: Record<string, { label: string; className: string }> = {
  live: { label: 'Live', className: 'bg-emerald-100 text-emerald-800' },
  testing: { label: 'Testing', className: 'bg-amber-100 text-amber-900' },
  draft: { label: 'Draft', className: 'bg-gray-200 text-gray-700' },
}

export function StatusPill({ status }: { status: string }) {
  const pill = STATUS_PILL[status] || STATUS_PILL.draft
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${pill.className}`}>{pill.label}</span>
}

export function Panel({ title, description, children, actions }: { title: string; description?: React.ReactNode; children?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-black/10 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-black text-gray-950">{title}</h2>
          {description ? <p className="mt-1 text-sm leading-6 text-gray-600">{description}</p> : null}
        </div>
        {actions ? <div className="flex shrink-0 flex-wrap gap-2">{actions}</div> : null}
      </div>
      {children ? <div className="mt-5">{children}</div> : null}
    </section>
  )
}

export function errorMessage(error: unknown, fallback: string) {
  return (error as Error)?.message || fallback
}
