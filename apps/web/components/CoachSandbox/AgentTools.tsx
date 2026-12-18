'use client'

import { useState } from 'react'
import toast from 'react-hot-toast'
import { ChevronRight } from 'lucide-react'
import { Button } from '@components/ui/button'
import { Switch } from '@components/ui/switch'
import { FIELD_BOX, LabeledField } from '@components/Plans/builder-parts/BuilderControls'
import { errorMessage, useCoachPolicy } from '@components/Admin/Platform/Coach/CoachShell'
import type { CoachAbility } from '@services/coach/admin'
import { cn } from '@/lib/utils'
import InThisSession from './SandboxUsage'
import { Loading, PanelHead, Problem, card, quiet, sectionTitle } from './parts'

const SWITCH = 'data-[state=checked]:bg-[var(--org-primary-color,hsl(var(--brand)))]'
/** The name a tool's calls carry in a reply's trace, where it differs from the tool's key. */
const TRACE_NAME: Record<string, string> = { open_pages: 'open_page' }

function useTools() {
  const policy = useCoachPolicy()
  async function turn(tool: CoachAbility, enabled: boolean) {
    try { await policy.mutate(await policy.api.update({ abilities: { [tool.key]: enabled } }, policy.token), { revalidate: false }) }
    catch (reason) { toast.error(errorMessage(reason, 'Could not change the tool.')) }
  }
  return { ...policy, turn }
}

/** R4/Panel · Tools (DEV-381 E17): every tool with its switch, by group; a row opens the one tool. */
export function AgentTools({ onBack, onOpen }: { onBack: () => void; onOpen: React.Dispatch<string> }) {
  const { data, error, turn } = useTools()
  const on = data?.abilities.filter((tool) => tool.enabled).length ?? 0
  return <div>
    <PanelHead title="Tools" onBack={onBack} sub={data ? `${data.abilities.length} tools · ${on} on` : undefined} />
    {error ? <Problem>{errorMessage(error, 'Could not load the tools.')}</Problem> : !data ? <Loading>Loading…</Loading> : <div className="space-y-5">
      {data.ability_groups.map((group) => {
        const tools = data.abilities.filter((tool) => tool.group === group.key)
        if (!tools.length) return null
        return <section key={group.key} aria-label={group.label}>
          <h3 className={cn(sectionTitle, 'mb-2')}>{group.label}</h3>
          <ul className={cn(card, 'divide-y divide-border overflow-hidden')}>
            {tools.map((tool) => <li key={tool.key} className={cn('flex items-center gap-3 px-4 py-3', !tool.enabled && 'text-muted-foreground')}>
              <button type="button" onClick={() => onOpen(tool.key)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                <span className="min-w-0 flex-1">
                  <span className={cn('block text-[15px] font-semibold', tool.enabled ? 'text-foreground' : 'text-muted-foreground')}>{tool.label}</span>
                  <span className="line-clamp-1 text-xs leading-4 text-muted-foreground">{tool.instructions ? 'Has instructions' : tool.detail}</span>
                </span>
                <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
              </button>
              <Switch checked={tool.enabled} onCheckedChange={(enabled) => void turn(tool, enabled)} aria-label={`${tool.label}: ${tool.enabled ? 'on' : 'off'}`} className={SWITCH} />
            </li>)}
          </ul>
        </section>
      })}
    </div>}
  </div>
}

/** R4/Panel · Tool (DEV-381 E18): its switch, what it does, its Instructions to Coach, and its calls in this session. */
export function AgentTool({ id, onBack }: { id: string; onBack: () => void }) {
  const { data, error, api, token, mutate, turn } = useTools()
  const tool = data?.abilities.find((item) => item.key === id)
  const [draft, setDraft] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  if (error) return <div><PanelHead title="Tool" onBack={onBack} /><Problem>{errorMessage(error, 'Could not load the tool.')}</Problem></div>
  if (!data) return <div><PanelHead title="Tool" onBack={onBack} /><Loading>Loading…</Loading></div>
  if (!tool) return <div><PanelHead title="Tool" onBack={onBack} /><Problem>Coach has no such tool.</Problem></div>
  const text = draft ?? tool.instructions
  const dirty = text !== tool.instructions

  async function save() {
    setBusy(true)
    try { await mutate(await api.update({ tool_instructions: { [id]: text } }, token), { revalidate: false }); setDraft(null) }
    catch (reason) { toast.error(errorMessage(reason, 'Could not save the instructions.')) }
    finally { setBusy(false) }
  }

  return <div>
    <PanelHead title={tool.label} onBack={onBack} action={<Switch checked={tool.enabled} onCheckedChange={(enabled) => void turn(tool, enabled)} aria-label={`${tool.label}: ${tool.enabled ? 'on' : 'off'}`} className={SWITCH} />} />
    <p className="text-[15px] leading-6 text-muted-foreground">{tool.detail}</p>
    <div className="mt-5">
      <LabeledField label="Instructions" hint={tool.enabled ? 'Coach reads these with the tool.' : 'Kept while the tool is off; Coach reads them when it is on.'}>{(field) => <textarea id={field} rows={6} maxLength={4000} value={text} placeholder="When and how Coach should use this tool"
        onChange={(event) => setDraft(event.target.value)} className={cn(FIELD_BOX, 'bg-muted text-[15px] leading-6')} />}</LabeledField>
      <div className="mt-2 flex items-center justify-end gap-1">
        <span className={cn(quiet, 'mr-auto')}>{text.length.toLocaleString()} of 4,000 characters</span>
        {dirty ? <Button type="button" variant="ghost" size="sm" className="h-9 px-3 text-[13px]" disabled={busy} onClick={() => setDraft(null)}>Undo</Button> : null}
        <Button type="button" variant="outline" size="sm" className="h-9 px-4 text-[13px] font-semibold" disabled={busy || !dirty} onClick={() => void save()}>{dirty ? 'Save' : 'Saved'}</Button>
      </div>
    </div>
    <InThisSession section="tools" name={TRACE_NAME[id] || id} verb="Called" />
  </div>
}
