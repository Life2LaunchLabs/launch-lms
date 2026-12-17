'use client'

import { useEffect, useState } from 'react'
import { Button } from '@components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@components/ui/dialog'
import type { CoachAgentCard } from '@services/coach/admin'
import { sandboxApi, type SandboxChoice, type SandboxView } from '@services/coach/sandbox'
import { agentPageOnMainSite } from '@services/coach/sandboxPaths'

/** Done (CO-10 R11): keep or drop each agent's unsaved changes, then back to the agent page. */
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
      window.location.assign(agentPageOnMainSite(view.main_org_slug, result.agent, window.location.host))
    } catch (failure) { setError((failure as Error).message); setBusy(false) }
  }

  return <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose() }}>
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>Finish testing?</DialogTitle>
        <DialogDescription>{agents?.length ? 'These agents have unsaved changes. Choose what to keep.' : 'The demo learner is thrown away. Nothing here touched a real learner.'}</DialogDescription>
      </DialogHeader>
      {!agents && !error ? <p role="status" className="text-sm text-muted-foreground">Checking for unsaved changes…</p> : null}
      {agents?.length ? <ul className="space-y-2">{agents.map((agent) => <li key={agent.agent_uuid} className="rounded-xl border p-3">
        <p className="text-sm font-semibold">{agent.name}</p>
        <p className="text-xs text-muted-foreground">Changed: {agent.changed.join(', ') || 'new agent'}</p>
        <fieldset className="mt-2 flex gap-4 text-sm"><legend className="sr-only">{agent.name}</legend>
          {(['save', 'discard'] as SandboxChoice[]).map((choice) => <label key={choice} className="flex items-center gap-1.5">
            <input type="radio" name={`done-${agent.agent_uuid}`} checked={choices[agent.agent_uuid] === choice} disabled={choice === 'discard' && !agent.version} onChange={() => setChoices({ ...choices, [agent.agent_uuid]: choice })} />
            {choice === 'save' ? 'Save as version' : 'Discard'}
          </label>)}
        </fieldset>
      </li>)}</ul> : null}
      {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
      <DialogFooter className="gap-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Keep testing</Button>
        <Button type="button" onClick={() => void finish()} disabled={busy || (!agents && !error)}>{busy ? 'Finishing…' : 'Finish'}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
}
