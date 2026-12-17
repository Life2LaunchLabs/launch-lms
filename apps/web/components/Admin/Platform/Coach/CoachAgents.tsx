'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React, { type Dispatch } from 'react'
import toast from 'react-hot-toast'
import useSWR from 'swr'
import { BookOpen, Copy, FlaskConical, Loader2, Plus, Wrench } from 'lucide-react'
import { Button } from '@components/ui/button'
import { sandboxLink } from '@services/coach/sandboxPaths'
import { Input } from '@components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@components/ui/dialog'
import { CoachFace } from '@components/Hub/library/CoachFace'
import type { CoachAvatarSet } from '@components/Hub/library/coachFaces'
import { routePaths } from '@services/config/config'
import { COACH_POLICY_PATH, coachAgentsApi, type CoachAgentCard } from '@services/coach/admin'
import { coachFaceApi, coachFaceKeys, type CoachAvatarSets } from '@services/coach/face'
import { StatusPill, errorMessage, useCoachHref, useCoachToken } from './CoachShell'

export function useCoachAgents() {
  const token = useCoachToken()
  const agents = useSWR<{ agents: CoachAgentCard[] }>(token ? [`${COACH_POLICY_PATH}/agents`, token] : null, () => coachAgentsApi.list(token))
  const faces = useSWR<CoachAvatarSets>(token ? [coachFaceKeys.sets(), 'all', token] : null, () => coachFaceApi.sets(token as string))
  const faceOf = (uuid: string | null): CoachAvatarSet | null => {
    const found = uuid ? faces.data?.sets.find((set) => set.set_uuid === uuid) : undefined
    return found ? found.sides : null
  }
  return { ...agents, token, faceOf }
}

/** The Agents tab (CO-9 R4): the live agent on top under LIVE, then agents in development with a Copy an agent tile. */
export default function CoachAgents({ onNew }: { onNew: Dispatch<CoachAgentCard | undefined> }) {
  const { data, error, faceOf } = useCoachAgents()
  if (error) return <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">The agents could not be loaded. {errorMessage(error, '')}</p>
  if (!data) return <p role="status" className="text-sm text-gray-500">Loading the agents…</p>
  const live = data.agents.find((agent) => agent.live)
  const others = data.agents.filter((agent) => !agent.live)
  return (
    <div className="space-y-6">
      {live ? (
        <section aria-labelledby="coach-live-agent">
          <h2 id="coach-live-agent" className="mb-2 text-xs font-black tracking-wide text-gray-500">LIVE</h2>
          <AgentCard agent={live} face={faceOf(live.face)} wide />
        </section>
      ) : null}
      <section aria-labelledby="coach-dev-agents">
        <h2 id="coach-dev-agents" className="mb-2 text-xs font-black tracking-wide text-gray-500">IN DEVELOPMENT</h2>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {others.map((agent) => <li key={agent.agent_uuid}><AgentCard agent={agent} face={faceOf(agent.face)} /></li>)}
          <li>
            <button type="button" onClick={() => onNew(live)} className="flex h-full min-h-44 w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-black/15 p-5 text-sm font-bold text-gray-600 hover:border-black/30 hover:text-gray-950">
              <Copy size={20} aria-hidden="true" />Copy an agent
              <span className="text-xs font-normal text-gray-500">Start from an agent&apos;s settings and change what you like</span>
            </button>
          </li>
        </ul>
      </section>
    </div>
  )
}

function AgentCard({ agent, face, wide }: { agent: CoachAgentCard; face: CoachAvatarSet | null; wide?: boolean }) {
  const href = useCoachHref()
  return (
    <article className={`flex h-full flex-col gap-4 rounded-2xl border border-black/10 bg-white p-5 shadow-sm ${wide ? 'sm:flex-row sm:items-center' : ''}`}>
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <CoachFace emote="idle" size={48} set={face} className="shrink-0" label={`${agent.name}'s face`} />
        <div className="min-w-0">
          <h3 className="flex flex-wrap items-center gap-2 text-base font-black text-gray-950">{agent.name}<StatusPill status={agent.status} /></h3>
          <p className="mt-0.5 truncate text-sm text-gray-600">{agent.model}</p>
          <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-500">
            <span className="inline-flex items-center gap-1"><BookOpen size={13} aria-hidden="true" />{agent.playbook_count === 1 ? '1 playbook' : `${agent.playbook_count} playbooks`}</span>
            <span className="inline-flex items-center gap-1"><Wrench size={13} aria-hidden="true" />{agent.tool_count} of {agent.tool_total} tools</span>
            <span>{agent.version ? `Version ${agent.version}` : 'No version yet'}{agent.changed.length && agent.version ? ' · unsaved changes' : ''}</span>
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button asChild size="sm"><Link href={href(routePaths.owner.platform.coachAgent(agent.agent_uuid))}>Open</Link></Button>
        <Button asChild size="sm" variant="outline"><a href={sandboxLink(agent.agent_uuid)}><FlaskConical size={14} />Try in sandbox</a></Button>
      </div>
    </article>
  )
}

/** New agent (CO-9 R6): a copy of an agent, or blank. Opens the new agent's page. */
export function NewAgentDialog({ open, copyFrom, onClose }: { open: boolean; copyFrom?: CoachAgentCard; onClose: () => void }) {
  const router = useRouter()
  const href = useCoachHref()
  const { data, token, mutate } = useCoachAgents()
  const [source, setSource] = React.useState<string>('')
  const [name, setName] = React.useState('')
  const [busy, setBusy] = React.useState(false)

  React.useEffect(() => {
    if (!open) return
    setSource(copyFrom?.agent_uuid || '')
    setName(copyFrom ? `${copyFrom.name} copy` : '')
  }, [open, copyFrom])

  async function create(event: React.FormEvent) {
    event.preventDefault()
    if (!name.trim()) return
    setBusy(true)
    try {
      const made = await coachAgentsApi.create({ name: name.trim(), copy_from: source || null }, token)
      await mutate()
      toast.success(`${made.name} made.`)
      onClose()
      router.push(href(routePaths.owner.platform.coachAgent(made.agent_uuid)))
    } catch (reason) {
      toast.error(errorMessage(reason, 'Could not make the agent.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={create} className="space-y-4">
          <DialogHeader>
            <DialogTitle>New agent</DialogTitle>
            <DialogDescription>Start from a copy of an agent, or blank. Nothing reaches learners until you make it live.</DialogDescription>
          </DialogHeader>
          <fieldset className="space-y-2">
            <legend className="text-sm font-bold text-gray-900">Start from</legend>
            {(data?.agents || []).map((agent) => (
              <label key={agent.agent_uuid} className="flex items-center gap-3 rounded-xl border border-black/10 p-3 text-sm has-[:checked]:border-gray-950">
                <input type="radio" name="coach-agent-source" value={agent.agent_uuid} checked={source === agent.agent_uuid} onChange={() => { setSource(agent.agent_uuid); if (!name.trim() || name.endsWith(' copy')) setName(`${agent.name} copy`) }} />
                <span className="min-w-0 flex-1"><span className="font-bold text-gray-950">A copy of {agent.name}</span><span className="block truncate text-xs text-gray-500">{agent.model} · {agent.playbook_count} playbooks</span></span>
                <StatusPill status={agent.status} />
              </label>
            ))}
            <label className="flex items-center gap-3 rounded-xl border border-black/10 p-3 text-sm has-[:checked]:border-gray-950">
              <input type="radio" name="coach-agent-source" value="" checked={source === ''} onChange={() => setSource('')} />
              <span><span className="font-bold text-gray-950">Blank</span><span className="block text-xs text-gray-500">The starting playbooks, every tool on, no model yet</span></span>
            </label>
          </fieldset>
          <label className="block"><span className="text-sm font-bold text-gray-900">Name</span>
            <Input value={name} maxLength={120} onChange={(event) => setName(event.target.value)} placeholder="Coach, warmer" className="mt-2" required /></label>
          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button type="submit" disabled={busy || !name.trim()}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}Make agent</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
