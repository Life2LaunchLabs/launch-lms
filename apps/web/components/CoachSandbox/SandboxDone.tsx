'use client'

import { useEffect, useState } from 'react'
import { Button } from '@components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@components/ui/dialog'
import { Segmented } from '@components/Plans/builder-parts/BuilderControls'
import type { CoachAgentCard } from '@services/coach/admin'
import { sandboxApi, type SandboxChoice, type SandboxView } from '@services/coach/sandbox'
import { agentPageOnMainSite } from '@services/coach/sandboxPaths'
import { Loading, Problem, card, learnerName } from './parts'

const SECTION_NAMES: Record<string, string> = { model: 'Model', playbooks: 'Playbooks', face: 'Face', tools: 'Tools' }
const CHOICES = [{ value: 'save', label: 'Save' }, { value: 'discard', label: 'Discard' }] as const

function summary(agent: CoachAgentCard) {
  if (!agent.version) return 'New agent · saves as v1.'
  const sections = agent.changed.map((section) => SECTION_NAMES[section] || section)
  return `${sections.length} ${sections.length === 1 ? 'change' : 'changes'}${sections.length ? ` · ${sections.join(', ')}` : ''}. Saves as v${agent.version + 1}.`
}

/** Done (CO-10 R11, DEV-381 Done dialog): one card per agent with unsaved changes, Save or Discard, then back to the agent page. */
export default function SandboxDone({ view, onClose }: { view: SandboxView; onClose: () => void }) {
  const [agents, setAgents] = useState<CoachAgentCard[] | null>(null)
  const [choices, setChoices] = useState<Record<string, SandboxChoice>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    sandboxApi.unsaved().then((result) => {
      setAgents(result.agents)
      setChoices(Object.fromEntries(result.agents.map((agent) => [agent.agent_uuid, 'save' as SandboxChoice])))
    }).catch((failure) => setError((failure as Error).message))
  }, [])

  async function finish() {
    setBusy(true); setError('')
    try {
      const result = await sandboxApi.finish(choices)
      window.location.assign(agentPageOnMainSite(view.main_org_slug, result.agent))
    } catch (failure) { setError((failure as Error).message); setBusy(false) }
  }

  const name = learnerName(view)
  return <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose() }}>
    <DialogContent className="gap-4 rounded-[24px] border-border bg-card p-6 sm:max-w-[480px]">
      <DialogHeader className="text-left">
        <DialogTitle className="text-2xl font-extrabold tracking-[-0.02em]">Done testing?</DialogTitle>
        <DialogDescription className="text-[15px] leading-6">
          {name === 'the learner' ? 'The demo copy' : `${name}’s demo copy`} and the chats are thrown away.{agents?.length ? ' Choose what happens to each agent’s changes.' : ' Nothing here touched a real learner.'}
        </DialogDescription>
      </DialogHeader>
      {!agents && !error ? <Loading>Checking for unsaved changes…</Loading> : null}
      {agents?.length ? <ul className="space-y-3">{agents.map((agent) => <li key={agent.agent_uuid} className={`${card} flex items-center gap-3 p-4`}>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold text-foreground">{agent.name}</p>
          <p className="text-[13px] leading-[18px] text-muted-foreground">{summary(agent)}</p>
        </div>
        <Segmented label={`${agent.name}: save or discard`} options={CHOICES} value={choices[agent.agent_uuid] || 'save'} className="w-40 shrink-0"
          disabled={busy} onChange={(choice) => setChoices({ ...choices, [agent.agent_uuid]: agent.version || choice === 'save' ? choice : 'save' })} />
      </li>)}</ul> : null}
      {error ? <Problem>{error}</Problem> : null}
      <DialogFooter className="flex-row justify-end gap-2">
        <Button type="button" variant="ghost" className="h-10 rounded-full px-4 text-[15px] font-semibold" onClick={onClose} disabled={busy}>Keep testing</Button>
        <Button type="button" className="h-10 rounded-full bg-[var(--org-primary-color,hsl(var(--brand)))] px-5 text-[15px] font-semibold text-[var(--org-on-primary-color,#fff)] hover:brightness-105"
          onClick={() => void finish()} disabled={busy || (!agents && !error)}>{busy ? 'Finishing…' : 'Finish'}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
}
