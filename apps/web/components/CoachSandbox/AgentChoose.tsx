'use client'

import { useState } from 'react'
import toast from 'react-hot-toast'
import { Button } from '@components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@components/ui/select'
import { FIELD_BOX, LabeledField } from '@components/Plans/builder-parts/BuilderControls'
import { CoachFace } from '@components/Hub/library/CoachFace'
import { errorMessage, useCoachToken } from '@components/Admin/Platform/Coach/CoachShell'
import { coachAgentApi, coachAgentsApi, type CoachAgentCard } from '@services/coach/admin'
import { sandboxApi, type SandboxView } from '@services/coach/sandbox'
import { cn } from '@/lib/utils'
import { AgentStatus, PanelHead, card, quiet } from './parts'

const SECTION_NAMES: Record<string, string> = { model: 'Model', playbooks: 'Playbooks', face: 'Face', tools: 'Tools' }
const unsaved = (agent: CoachAgentCard) => Boolean(agent.version) && agent.changed.length > 0

function line(agent: CoachAgentCard, here: boolean): string {
  const bits = [here ? 'In this chat' : agent.version ? `v${agent.version}` : 'No version yet']
  bits.push(unsaved(agent) ? `unsaved: ${agent.changed.map((section) => SECTION_NAMES[section] || section).join(', ')}` : agent.version ? 'no changes' : 'not saved yet')
  return bits.join(' · ')
}

/** R4/Panel · Choose agent (DEV-381 E8): every agent; pick one to send the next message to it. */
export function AgentChoose({ view, onBack, onNew, onChanged }: { view: SandboxView; onBack: () => void; onNew: () => void; onChanged: () => Promise<unknown> }) {
  const token = useCoachToken()
  const [busy, setBusy] = useState('')
  async function act(key: string, action: () => Promise<unknown>, done: string, failed: string) {
    setBusy(key)
    try { await action(); await onChanged(); toast.success(done) }
    catch (reason) { toast.error(errorMessage(reason, failed)) }
    finally { setBusy('') }
  }
  const choose = (agent: CoachAgentCard) => act(`switch:${agent.agent_uuid}`, async () => { await sandboxApi.switchAgent(agent.agent_uuid); onBack() }, `Your next message goes to ${agent.name}.`, 'Could not switch the agent.')

  return <div>
    <PanelHead title="Agents" onBack={onBack} action={<Button type="button" variant="outline" size="sm" className="h-9 px-4 text-[13px] font-semibold" onClick={onNew}>New agent</Button>} />
    <ul className="space-y-3" aria-label="Agents">
      {view.agents.map((agent) => {
        const here = agent.agent_uuid === view.agent.agent_uuid
        const api = coachAgentApi(agent.agent_uuid)
        return <li key={agent.agent_uuid} className={cn(card, 'p-4', here && 'border-2 border-[var(--org-primary-color,hsl(var(--brand)))]')}>
          <button type="button" disabled={here || Boolean(busy)} onClick={() => void choose(agent)} aria-current={here || undefined} className="flex w-full items-center gap-3 text-left disabled:cursor-default">
            <CoachFace size={36} emote="idle" />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2 text-[15px] font-bold text-foreground"><span className="truncate">{agent.name}</span><AgentStatus status={agent.status} /></span>
              <span className="block text-xs text-muted-foreground">{line(agent, here)}</span>
            </span>
          </button>
          {unsaved(agent) ? <div className="mt-3 flex gap-2 pl-12">
            <Button type="button" variant="outline" size="sm" className="h-8 px-3 text-[13px] font-semibold" disabled={Boolean(busy)} onClick={() => void act(`save:${agent.agent_uuid}`, () => api.release('Saved from the Coach sandbox', token), `${agent.name} saved as v${(agent.version || 0) + 1}.`, 'Could not save a version.')}>Save</Button>
            <Button type="button" variant="ghost" size="sm" className="h-8 px-3 text-[13px] font-semibold" disabled={Boolean(busy)} onClick={() => void act(`discard:${agent.agent_uuid}`, () => api.discardDraft(token), `${agent.name}’s changes discarded.`, 'Could not discard the changes.')}>Discard</Button>
          </div> : null}
        </li>
      })}
    </ul>
  </div>
}

/** R4/Panel · New agent (DEV-381 E9): a copy of an agent, or blank; the next message goes to it. */
export function AgentNew({ view, onBack, onMade }: { view: SandboxView; onBack: () => void; onMade: () => void }) {
  const token = useCoachToken()
  const [blank, setBlank] = useState(false)
  const [from, setFrom] = useState(view.agent.agent_uuid)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const source = view.agents.find((agent) => agent.agent_uuid === from)

  async function create() {
    setBusy(true)
    try {
      const made = await coachAgentsApi.create({ name: name.trim(), copy_from: blank ? null : from }, token)
      await sandboxApi.switchAgent(made.agent_uuid)
      toast.success(`${made.name} made. Your next message goes to it.`)
      onMade()
    } catch (reason) { toast.error(errorMessage(reason, 'Could not make the agent.')); setBusy(false) }
  }
  const option = (on: boolean, title: string, detail: string, pick: () => void) => <button type="button" role="radio" aria-checked={on} onClick={pick}
    className={cn(card, 'flex-1 p-3 text-left', on && 'border-2 border-[var(--org-primary-color,hsl(var(--brand)))]')}>
    <span className="block text-[15px] font-bold text-foreground">{title}</span><span className="block text-xs leading-4 text-muted-foreground">{detail}</span>
  </button>

  return <div>
    <PanelHead title="New agent" onBack={onBack} />
    <div role="radiogroup" aria-label="Start from" className="flex gap-2">
      {option(!blank, 'Copy an agent', 'Keeps its model, playbooks, face and tools', () => setBlank(false))}
      {option(blank, 'Blank', 'Default model, nothing else yet', () => setBlank(true))}
    </div>
    <div className="mt-4 space-y-4">
      {!blank ? <LabeledField label="Copy from">{(id) => <Select value={from} onValueChange={setFrom}>
        <SelectTrigger id={id} className="h-11 rounded-[10px]"><SelectValue /></SelectTrigger>
        <SelectContent>{view.agents.map((agent) => <SelectItem key={agent.agent_uuid} value={agent.agent_uuid}>{agent.name}{agent.version ? ` · v${agent.version}` : ''}{agent.live ? ' (live)' : ''}</SelectItem>)}</SelectContent>
      </Select>}</LabeledField> : null}
      <LabeledField label="Name">{(id) => <input id={id} className={FIELD_BOX} value={name} maxLength={120} placeholder={source && !blank ? `${source.name} · shorter replies` : 'Gentle Coach'} onChange={(event) => setName(event.target.value)} />}</LabeledField>
    </div>
    <p className={cn(quiet, 'mt-3')}>{blank ? 'Starts with the starting playbooks and no model. Pick one under Model.' : 'A copy keeps the agent’s unsaved changes too.'}</p>
    <div className="mt-5 flex justify-end gap-2">
      <Button type="button" variant="ghost" onClick={onBack} disabled={busy}>Cancel</Button>
      <Button type="button" disabled={busy || !name.trim()} onClick={() => void create()} className="bg-[var(--org-primary-color,hsl(var(--brand)))] px-5 text-[var(--org-on-primary-color,#fff)]">{busy ? 'Making it…' : 'Create and use'}</Button>
    </div>
  </div>
}
