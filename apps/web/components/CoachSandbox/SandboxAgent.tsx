'use client'

import { useEffect, useState } from 'react'
import useSWR from 'swr'
import toast from 'react-hot-toast'
import { ArrowLeft, ChevronDown, ChevronRight, Loader2, Plus } from 'lucide-react'
import { Button } from '@components/ui/button'
import { Input } from '@components/ui/input'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@components/ui/dropdown-menu'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@components/ui/select'
import CoachAgentSection from '@components/Admin/Platform/Coach/CoachAgentSection'
import { SECTIONS } from '@components/Admin/Platform/Coach/CoachAgentPage'
import { CoachAgentScope, StatusPill, errorMessage, useCoachPolicy, useCoachToken } from '@components/Admin/Platform/Coach/CoachShell'
import { COACH_POLICY_PATH, coachAgentApi, coachAgentsApi, type CoachAgentSection as Section, type CoachAgentView } from '@services/coach/admin'
import { sandboxApi, type SandboxView } from '@services/coach/sandbox'
import SandboxUsage from './SandboxUsage'
import { useSandboxState } from './sandboxStore'
import { card, cardTitle } from './SandboxScenario'

/** The section's settings inside the sidebar, as the sandbox's agent (R6). */
function SectionSettings({ section }: { section: Section }) {
  const { data, error } = useCoachPolicy()
  if (error) return <p role="alert" className="text-sm text-red-600">{errorMessage(error, 'Could not load the settings.')}</p>
  if (!data) return <p role="status" className="text-sm text-muted-foreground">Loading…</p>
  return <div className="coach-sandbox-section space-y-4 [&_h1]:text-lg"><CoachAgentSection section={section} policy={data} /></div>
}

/** Agent (CO-10 R6): pick the agent, keep or drop its changes, and change its sections as you go. */
export default function SandboxAgent({ view, onChanged }: { view: SandboxView; onChanged: () => Promise<unknown> }) {
  const token = useCoachToken()
  const agentUuid = view.agent.agent_uuid
  const [open, setOpen] = useState<Section | null>(null)
  const [busy, setBusy] = useState('')
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const detail = useSWR<CoachAgentView>(token ? [`${COACH_POLICY_PATH}/agents`, agentUuid, token, 'sandbox'] : null, () => coachAgentsApi.get(agentUuid, token), { refreshInterval: open ? 0 : 4000 })
  const agent = detail.data
  const changes = agent?.versions.draft_changes.length || 0

  async function act(key: string, action: () => Promise<unknown>, done: string, failed: string) {
    setBusy(key)
    try { await action(); await Promise.all([detail.mutate(), onChanged()]); if (done) toast.success(done) }
    catch (reason) { toast.error(errorMessage(reason, failed)) }
    finally { setBusy('') }
  }
  const choose = (uuid: string) => act('switch', () => sandboxApi.switchAgent(uuid), 'Your next message goes to this agent.', 'Could not switch the agent.')
  async function create(event: React.FormEvent) {
    event.preventDefault()
    if (!name.trim()) return
    await act('new', async () => { const made = await coachAgentsApi.create({ name: name.trim(), copy_from: agentUuid }, token); await sandboxApi.switchAgent(made.agent_uuid) }, 'Agent made. Your next message goes to it.', 'Could not make the agent.')
    setNaming(false); setName('')
  }
  const api = coachAgentApi(agentUuid)
  const { focus } = useSandboxState()
  useEffect(() => { if (focus) setOpen(focus.section as Section) }, [focus])

  if (open) return <CoachAgentScope agent={agentUuid}>
    <div className="space-y-3">
      <Button type="button" variant="ghost" size="sm" className="-ml-2 gap-1" onClick={() => { setOpen(null); void detail.mutate() }}><ArrowLeft className="h-4 w-4" />{view.agent.name}</Button>
      <SectionSettings section={open} />
      <SandboxUsage section={open} />
    </div>
  </CoachAgentScope>

  return <div className="space-y-3">
    <section className={card} aria-label="Agent">
      <label className={cardTitle} htmlFor="sandbox-agent">Agent</label>
      <div className="mt-1 flex items-center gap-2">
        <Select value={agentUuid} onValueChange={(value) => void choose(value)} disabled={busy !== ''}>
          <SelectTrigger id="sandbox-agent" className="h-9 min-w-0 flex-1"><SelectValue placeholder="Choose agent" /></SelectTrigger>
          <SelectContent>{view.agents.map((item) => <SelectItem key={item.agent_uuid} value={item.agent_uuid}>{item.name}{item.live ? ' (live)' : ''}</SelectItem>)}</SelectContent>
        </Select>
        <Button type="button" variant="outline" size="sm" className="h-9" onClick={() => setNaming(!naming)} aria-expanded={naming}><Plus className="h-4 w-4" />New agent</Button>
      </div>
      {naming ? <form onSubmit={create} className="mt-2 flex gap-2">
        <Input aria-label="New agent's name" placeholder="Name, e.g. Gentle Coach" value={name} maxLength={120} onChange={(event) => setName(event.target.value)} className="h-9" autoFocus />
        <Button type="submit" size="sm" className="h-9" disabled={!name.trim() || busy !== ''}>Make</Button>
      </form> : null}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <StatusPill status={view.agent.status} />
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button type="button" variant="outline" size="sm" className="h-8 gap-1">{agent?.version ? `Version ${agent.version}` : 'No version yet'}{changes ? ` · ${changes} unsaved` : ''}<ChevronDown className="h-3.5 w-3.5" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-72">
            <DropdownMenuLabel className="font-normal text-muted-foreground">{changes ? `${changes === 1 ? '1 unsaved change' : `${changes} unsaved changes`}: ${agent?.versions.draft_changes.slice(0, 3).join('; ')}` : 'No unsaved changes'}</DropdownMenuLabel>
            <div className="px-2 pb-2"><Input aria-label="What this version is for (optional)" placeholder="What this version is for (optional)" value={note} maxLength={2000} onChange={(event) => setNote(event.target.value)} onKeyDown={(event) => event.stopPropagation()} className="h-8 text-xs" /></div>
            <DropdownMenuItem disabled={!changes && Boolean(agent?.version)} onSelect={() => void act('save', () => api.release(note.trim(), token).then(() => setNote('')), 'Version saved.', 'Could not save a version.')}>Save as version</DropdownMenuItem>
            <DropdownMenuItem disabled={!changes || !agent?.version} onSelect={() => void act('discard', () => api.discardDraft(token), 'Unsaved changes discarded.', 'Could not discard the changes.')}>Discard unsaved changes</DropdownMenuItem>
            {!view.agent.live ? <DropdownMenuItem disabled={!agent?.version} onSelect={() => { if (window.confirm(`Make ${view.agent.name} live? Learners get version ${agent?.version} from their next conversation.`)) void act('live', () => coachAgentsApi.makeLive(agentUuid, token), `${view.agent.name} is live.`, 'Could not make the agent live.') }}>Make live</DropdownMenuItem> : null}
            {agent?.versions.releases.length ? <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs text-muted-foreground">History</DropdownMenuLabel>
              {agent.versions.releases.slice(0, 6).map((release) => <DropdownMenuItem key={release.release_uuid} disabled={release.current} onSelect={() => void act('roll', () => api.rollBack(release.release_uuid, token), `Version ${release.number} is current.`, 'Could not roll back.')}>
                <span className="min-w-0 flex-1 truncate">Version {release.number}{release.note ? ` · ${release.note}` : ''}</span>{release.current ? <span className="text-xs text-muted-foreground">current</span> : <span className="text-xs">Roll back</span>}
              </DropdownMenuItem>)}
            </> : null}
          </DropdownMenuContent>
        </DropdownMenu>
        {busy ? <Loader2 aria-label="Working" className="h-4 w-4 animate-spin" /> : null}
      </div>
    </section>

    {!agent ? <p role="status" className="text-sm text-muted-foreground">Loading the agent…</p> : <ul className="space-y-2" aria-label="Sections">
      {SECTIONS.map((section) => <li key={section.id}>
        <button type="button" onClick={() => setOpen(section.id)} className="flex w-full items-center gap-3 rounded-xl border bg-card p-3 text-left hover:border-foreground/30">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-muted">{section.icon}</span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2 text-sm font-semibold">{section.label}{agent.changed.includes(section.id) && agent.version ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">Changed</span> : null}</span>
            <span className="block truncate text-xs text-muted-foreground">{section.summary(agent)}</span>
          </span>
          <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
      </li>)}
    </ul>}
  </div>
}
