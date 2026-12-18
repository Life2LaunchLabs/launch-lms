'use client'

import { useState } from 'react'
import useSWR from 'swr'
import toast from 'react-hot-toast'
import { BookOpen, ChevronDown, Settings, Sparkles, UserRound } from 'lucide-react'
import { Button } from '@components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from '@components/ui/dropdown-menu'
import { CoachFace } from '@components/Hub/library/CoachFace'
import { CoachAgentScope, errorMessage, useCoachToken } from '@components/Admin/Platform/Coach/CoachShell'
import { COACH_POLICY_PATH, coachAgentApi, coachAgentsApi, type CoachAgentSection as Section, type CoachAgentView } from '@services/coach/admin'
import { type SandboxView } from '@services/coach/sandbox'
import { AgentChoose, AgentNew } from './AgentChoose'
import AgentFace from './AgentFace'
import AgentModel from './AgentModel'
import { AgentPlaybook, AgentPlaybooks } from './AgentPlaybooks'
import { AgentTool, AgentTools } from './AgentTools'
import { AgentStatus, Loading, SectionCard } from './parts'
import { useSandboxState } from './sandboxStore'

export type AgentPanel = { view: 'home' | 'choose' | 'new' | Section | 'playbook' | 'tool'; id?: string }
const changes = (count: number) => `${count} unsaved ${count === 1 ? 'change' : 'changes'}`
const when = (at: string) => new Date(at.endsWith('Z') ? at : `${at}Z`).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

const SECTIONS: { id: Section; label: string; icon: React.ReactNode; summary: (agent: CoachAgentView) => string }[] = [ // eslint-disable-line no-unused-vars
  { id: 'model', label: 'Model', icon: <Settings />, summary: (agent) => agent.model },
  { id: 'playbooks', label: 'Playbooks', icon: <BookOpen />, summary: (agent) => `${agent.always_count} always on · ${Math.max(0, agent.playbook_count - agent.always_count - agent.off_count)} matched${agent.off_count ? ` · ${agent.off_count} off` : ''}` },
  { id: 'face', label: 'Face', icon: <UserRound />, summary: (agent) => agent.face_name },
  { id: 'tools', label: 'Tools', icon: <Sparkles />, summary: (agent) => `${agent.tool_total} tools · ${agent.tool_count} on` },
]

/** Agent (CO-10 R6, DEV-381 E6–E19): the agent's header, then its sections, each opened in the sidebar. */
export default function SandboxAgent({ view, onChanged }: { view: SandboxView; onChanged: () => Promise<unknown> }) {
  const token = useCoachToken()
  const agentUuid = view.agent.agent_uuid
  const [panel, setPanel] = useState<AgentPanel>({ view: 'home' })
  const detail = useSWR<CoachAgentView>(token ? [`${COACH_POLICY_PATH}/agents`, agentUuid, token, 'sandbox'] : null, () => coachAgentsApi.get(agentUuid, token), { refreshInterval: panel.view === 'home' ? 4000 : 0 })
  const { focus } = useSandboxState()
  // A tool chip in chat opens Tools, on the one tool when the chip names it (R8). Adjusted while rendering, once per tap.
  // A tap that just opened this tab still counts; an old one doesn't.
  const [seen, setSeen] = useState(() => (focus && Date.now() - focus.at < 2000 ? 0 : focus?.at ?? 0))
  if (focus && focus.at !== seen) {
    setSeen(focus.at)
    setPanel(focus.item ? { view: focus.section === 'tools' ? 'tool' : 'playbook', id: focus.item } : { view: focus.section as Section })
  }
  const refresh = () => Promise.all([detail.mutate(), onChanged()])
  const home = () => { setPanel({ view: 'home' }); void refresh() }
  const agent = detail.data

  const body = panel.view === 'choose' ? <AgentChoose view={view} onBack={home} onNew={() => setPanel({ view: 'new' })} onChanged={refresh} />
    : panel.view === 'new' ? <AgentNew view={view} onBack={() => setPanel({ view: 'choose' })} onMade={home} />
      : panel.view === 'model' ? <AgentModel onBack={home} />
        : panel.view === 'playbooks' ? <AgentPlaybooks onBack={home} onOpen={(id) => setPanel({ view: 'playbook', id })} />
          : panel.view === 'playbook' ? <AgentPlaybook id={panel.id || ''} onBack={() => setPanel({ view: 'playbooks' })} />
            : panel.view === 'tools' ? <AgentTools onBack={home} onOpen={(id) => setPanel({ view: 'tool', id })} />
              : panel.view === 'tool' ? <AgentTool id={panel.id || ''} onBack={() => setPanel({ view: 'tools' })} />
                : panel.view === 'face' ? <AgentFace onBack={home} />
                  : null
  if (body) return <CoachAgentScope agent={agentUuid}>{body}</CoachAgentScope>

  return <div className="space-y-4">
    <div className="flex items-start gap-3">
      <CoachFace size={44} emote="idle" />
      <div className="min-w-0 flex-1">
        <button type="button" onClick={() => setPanel({ view: 'choose' })} aria-label={`Choose agent, now ${view.agent.name}`} className="flex max-w-full items-center gap-1 text-left text-lg font-extrabold leading-6 tracking-[-0.02em] text-foreground hover:underline">
          <span className="truncate">{view.agent.name}</span><ChevronDown aria-hidden className="h-4 w-4 shrink-0" />
        </button>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          {agent ? <VersionMenu view={view} agent={agent} onChanged={refresh} /> : null}
          <AgentStatus status={view.agent.status} />
        </div>
      </div>
    </div>
    {!agent ? <Loading>Loading the agent…</Loading> : <ul className="space-y-3" aria-label="Sections">
      {SECTIONS.map((section) => <li key={section.id}>
        <SectionCard icon={section.icon} title={section.label} summary={section.summary(agent)} changed={Boolean(agent.version) && agent.changed.includes(section.id)} onClick={() => setPanel({ view: section.id })} />
      </li>)}
    </ul>}
  </div>
}

/** R4/Version menu (DEV-381 E7): unsaved changes with Save and Discard, the current version, Make live and history. */
function VersionMenu({ view, agent, onChanged }: { view: SandboxView; agent: CoachAgentView; onChanged: () => Promise<unknown> }) {
  const token = useCoachToken()
  const api = coachAgentApi(agent.agent_uuid)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const count = agent.versions.draft_changes.length
  const next = (agent.version || 0) + 1
  const current = agent.versions.releases.find((release) => release.current)

  async function act(action: () => Promise<unknown>, done: string, failed: string) {
    setBusy(true)
    try { await action(); await onChanged(); toast.success(done) }
    catch (reason) { toast.error(errorMessage(reason, failed)) }
    finally { setBusy(false); setConfirming(false) }
  }
  const save = () => act(() => api.release('Saved from the Coach sandbox', token), `Saved as v${next}.`, 'Could not save a version.')

  return <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="sm" disabled={busy} className="h-8 gap-1 rounded-lg px-2.5 text-[13px] font-semibold">
          {agent.version ? `v${agent.version}` : 'No version yet'}{count ? ` · ${changes(count)}` : ''}<ChevronDown className="h-3.5 w-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-[300px] overflow-hidden rounded-2xl p-0">
        <div className="bg-muted px-4 py-3">
          <p className="text-[15px] font-bold text-foreground">{count ? 'Unsaved changes' : 'No unsaved changes'}</p>
          <p className="text-xs text-muted-foreground">{count ? `${changes(count).replace('unsaved ', '')} from this session` : 'Change a section to try something new.'}</p>
        </div>
        <div className="flex gap-2 px-3 py-2.5">
          <DropdownMenuItem asChild disabled={!count && Boolean(agent.version)} onSelect={() => void save()}><Button type="button" variant="outline" size="sm" className="h-9 px-4 text-[13px] font-semibold">Save as v{next}</Button></DropdownMenuItem>
          <DropdownMenuItem asChild disabled={!count || !agent.version} onSelect={() => void act(() => api.discardDraft(token), 'Unsaved changes discarded.', 'Could not discard the changes.')}><Button type="button" variant="ghost" size="sm" className="h-9 px-3 text-[13px] font-semibold">Discard</Button></DropdownMenuItem>
        </div>
        <DropdownMenuSeparator className="m-0" />
        {current ? <div className="px-4 py-2.5"><p className="text-[15px] font-bold text-foreground">v{current.number}</p><p className="text-xs text-muted-foreground">{[view.agent.copied_from ? `Copied from ${view.agent.copied_from}` : '', current.released_by, when(current.released_at)].filter(Boolean).join(' · ')}</p></div> : null}
        {current ? <DropdownMenuSeparator className="m-0" /> : null}
        {!view.agent.live ? <DropdownMenuItem disabled={!agent.version} onSelect={() => setConfirming(true)} className="flex-col items-start gap-0 rounded-none px-4 py-2.5">
          <span className="text-[15px] font-bold text-[var(--org-primary-color,hsl(var(--brand)))]">Make live</span>
          <span className="text-xs text-muted-foreground">Learners get this agent from their next message</span>
        </DropdownMenuItem> : null}
        <DropdownMenuSub>
          <DropdownMenuSubTrigger disabled={!agent.versions.releases.length} className="rounded-none px-4 py-2.5 text-[15px] font-bold">Version history</DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-64 rounded-2xl">
            {agent.versions.releases.slice(0, 8).map((release) => <DropdownMenuItem key={release.release_uuid} disabled={release.current} onSelect={() => void act(() => api.rollBack(release.release_uuid, token), `v${release.number} is current.`, 'Could not roll back.')}>
              <span className="min-w-0 flex-1 truncate">v{release.number}{release.note ? ` · ${release.note}` : ''}</span><span className="text-xs text-muted-foreground">{release.current ? 'Current' : 'Roll back'}</span>
            </DropdownMenuItem>)}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      </DropdownMenuContent>
    </DropdownMenu>
    <Dialog open={confirming} onOpenChange={(open) => { if (!busy) setConfirming(open) }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Make {view.agent.name} live?</DialogTitle>
          <DialogDescription>Every learner gets v{agent.version} from their next message.{count ? ` Its ${changes(count)} stay unsaved and don’t go live.` : ''}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="mt-4 gap-2">
          <Button type="button" variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>Cancel</Button>
          <Button type="button" disabled={busy} className="bg-[var(--org-primary-color,hsl(var(--brand)))] text-[var(--org-on-primary-color,#fff)]" onClick={() => void act(() => coachAgentsApi.makeLive(agent.agent_uuid, token), `${view.agent.name} is live.`, 'Could not make the agent live.')}>{busy ? 'Making it live…' : 'Make live'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>
}
