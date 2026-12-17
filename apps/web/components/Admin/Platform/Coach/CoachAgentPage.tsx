'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React from 'react'
import toast from 'react-hot-toast'
import useSWR from 'swr'
import { BookOpen, ChevronRight, Cpu, FlaskConical, Loader2, Pencil, Play, Radio, Smile, Trash2, Wrench } from 'lucide-react'
import { Button } from '@components/ui/button'
import { sandboxLink } from '@services/coach/sandboxPaths'
import { Input } from '@components/ui/input'
import { CoachFace } from '@components/Hub/library/CoachFace'
import { formatDateTime } from '@components/Admin/Platform/shared'
import { routePaths } from '@services/config/config'
import { COACH_POLICY_PATH, coachAgentsApi, type CoachAgentSection, type CoachAgentView } from '@services/coach/admin'
import { useCoachAgents } from './CoachAgents'
import CoachVersions from './CoachVersions'
import { RunBadge } from './CoachTestResults'
import { Panel, StatusPill, errorMessage, useCoachHref, useCoachPolicy } from './CoachShell'

export const SECTIONS = [
  { id: 'model', label: 'Model', icon: <Cpu size={18} aria-hidden="true" />, summary: (agent: CoachAgentView) => agent.tiers_set.length ? `${agent.model} · ${agent.tiers_set.length === 1 ? '1 tier' : `${agent.tiers_set.length} tiers`} set` : 'No model yet' },
  { id: 'playbooks', label: 'Playbooks', icon: <BookOpen size={18} aria-hidden="true" />, summary: (agent: CoachAgentView) => `${agent.playbook_count} playbooks · ${agent.always_count} always on${agent.off_count ? ` · ${agent.off_count} off` : ''}` },
  { id: 'face', label: 'Face', icon: <Smile size={18} aria-hidden="true" />, summary: (agent: CoachAgentView) => agent.face_name },
  { id: 'tools', label: 'Tools', icon: <Wrench size={18} aria-hidden="true" />, summary: (agent: CoachAgentView) => `${agent.tool_count} of ${agent.tool_total} on` },
] satisfies { id: CoachAgentSection; label: string; icon: React.ReactNode; summary: unknown }[]

export function sectionLabel(section: string): string {
  return SECTIONS.find((item) => item.id === section)?.label || 'Section'
}

/** One agent's page (CO-9 R5): header with Make live, section cards with a Changed pill, Versions and Tests. */
export default function CoachAgentPage({ agentUuid }: { agentUuid: string }) {
  const { token, api, mutate: mutatePolicy } = useCoachPolicy()
  const { faceOf, mutate: mutateAgents } = useCoachAgents()
  const href = useCoachHref()
  const router = useRouter()
  const { data, error, mutate } = useSWR<CoachAgentView>(token ? [`${COACH_POLICY_PATH}/agents`, agentUuid, token] : null, () => coachAgentsApi.get(agentUuid, token), {
    refreshInterval: (latest) => (latest?.tests.last_run?.status === 'running' ? 2000 : 0),
  })
  const [busy, setBusy] = React.useState<string | null>(null)
  const refresh = () => Promise.all([mutate(), mutatePolicy(), mutateAgents()])

  async function act(key: string, action: () => Promise<unknown>, done: string, failed: string) {
    setBusy(key)
    try {
      await action()
      await refresh()
      toast.success(done)
    } catch (reason) {
      toast.error(errorMessage(reason, failed))
    } finally {
      setBusy(null)
    }
  }

  if (error) return <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">This agent could not be loaded. {errorMessage(error, '')}</p>
  if (!data) return <p role="status" className="text-sm text-gray-500">Loading the agent…</p>

  function makeLive() {
    if (!data || !window.confirm(`Make ${data.name} live? Learners get version ${data.version} from their next conversation.`)) return
    void act('live', () => coachAgentsApi.makeLive(data.agent_uuid, token), `${data.name} is live.`, 'Could not make the agent live.')
  }

  async function remove() {
    if (!data || !window.confirm(`Delete ${data.name} and its versions? This can't be undone.`)) return
    setBusy('delete')
    try {
      await coachAgentsApi.remove(data.agent_uuid, token)
      await mutateAgents()
      toast.success(`${data.name} deleted.`)
      router.push(href(routePaths.owner.platform.coach()))
    } catch (reason) {
      toast.error(errorMessage(reason, 'Could not delete the agent.'))
      setBusy(null)
    }
  }

  const tests = data.tests
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start gap-4 rounded-2xl border border-black/10 bg-white p-5 shadow-sm">
        <CoachFace emote="idle" size={64} set={faceOf(data.face)} className="shrink-0" label={`${data.name}'s face`} />
        <div className="min-w-[12rem] flex-1">
          <AgentName agent={data} onRenamed={refresh} />
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-gray-600">
            <StatusPill status={data.status} />
            {data.copied_from ? <span>Copied from {data.copied_from}</span> : null}
            <span>{data.version ? `Version ${data.version}` : 'No version yet'}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!data.live ? <Button type="button" onClick={makeLive} disabled={busy !== null || !data.version} title={data.version ? undefined : 'Save a version first'}>{busy === 'live' ? <Loader2 size={15} className="animate-spin" /> : <Radio size={15} />}Make live</Button> : null}
          <Button asChild variant="outline"><a href={sandboxLink(data.agent_uuid)}><FlaskConical size={15} />Try in sandbox</a></Button>
          {!data.live ? <Button type="button" variant="ghost" aria-label={`Delete ${data.name}`} onClick={() => void remove()} disabled={busy !== null}><Trash2 size={15} /></Button> : null}
        </div>
      </header>
      {!data.version ? <p role="status" className="rounded-xl border border-amber-200 bg-amber-100 px-4 py-2 text-sm text-amber-900">Save a version before this agent can be made live.</p> : null}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <ul className="space-y-3" aria-label="Sections">
          {SECTIONS.map((section) => (
            <li key={section.id}>
              <Link href={href(routePaths.owner.platform.coachAgent(data.agent_uuid, section.id))} className="flex items-center gap-3 rounded-2xl border border-black/10 bg-white p-4 shadow-sm hover:border-black/25">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gray-100 text-gray-700">{section.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2 text-sm font-black text-gray-950">{section.label}{data.changed.includes(section.id) && data.version ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">Changed</span> : null}</span>
                  <span className="mt-0.5 block truncate text-xs text-gray-500">{section.summary(data)}</span>
                </span>
                <ChevronRight size={16} className="shrink-0 text-gray-400" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
        <div className="space-y-5">
          <CoachVersions versions={data.versions} live={data.live} onChanged={refresh} />
          <Panel
            title="Tests"
            description={tests.last_run ? `Last run ${formatDateTime(tests.last_run.started_at)} on these unsaved changes.` : tests.count ? 'Not run on these unsaved changes yet.' : 'No tests yet. Add them on the Tests tab.'}
            actions={tests.count ? <Button type="button" size="sm" variant="outline" disabled={busy !== null || tests.last_run?.status === 'running'} onClick={() => void act('tests', () => api.runTests(token), 'Tests started.', 'Could not start the tests.')}>{busy === 'tests' ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}Run all</Button> : null}
          >
            {tests.last_run ? <RunBadge run={tests.last_run} /> : null}
          </Panel>
        </div>
      </div>
    </div>
  )
}

function AgentName({ agent, onRenamed }: { agent: CoachAgentView; onRenamed: () => Promise<unknown> }) {
  const { token } = useCoachPolicy()
  const [editing, setEditing] = React.useState(false)
  const [name, setName] = React.useState(agent.name)
  React.useEffect(() => setName(agent.name), [agent.name])

  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (!name.trim() || name.trim() === agent.name) return setEditing(false)
    try {
      await coachAgentsApi.rename(agent.agent_uuid, name.trim(), token)
      await onRenamed()
      setEditing(false)
    } catch (reason) {
      toast.error(errorMessage(reason, 'Could not rename the agent.'))
    }
  }

  if (editing) {
    return (
      <form onSubmit={save} className="flex flex-wrap items-center gap-2">
        <label htmlFor="coach-agent-name" className="sr-only">Agent name</label>
        <Input id="coach-agent-name" value={name} maxLength={120} onChange={(event) => setName(event.target.value)} className="h-9 w-64 max-w-full" autoFocus />
        <Button type="submit" size="sm">Save</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => { setName(agent.name); setEditing(false) }}>Cancel</Button>
      </form>
    )
  }
  return (
    <h1 className="flex items-center gap-2 text-2xl font-black text-gray-950">
      <span className="min-w-0 truncate">{agent.name}</span>
      <button type="button" onClick={() => setEditing(true)} aria-label={`Rename ${agent.name}`} className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-950"><Pencil size={15} /></button>
    </h1>
  )
}
