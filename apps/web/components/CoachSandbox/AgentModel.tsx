'use client'

import { useMemo, useState } from 'react'
import useSWR from 'swr'
import toast from 'react-hot-toast'
import { ChevronDown } from 'lucide-react'
import { Button } from '@components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@components/ui/select'
import { LabeledField } from '@components/Plans/builder-parts/BuilderControls'
import { errorMessage, useCoachPolicy } from '@components/Admin/Platform/Coach/CoachShell'
import { COACH_POLICY_PATH, PROVIDER_NAMES, coachAdminApi, type CoachModelSettings, type CoachPolicy } from '@services/coach/admin'
import { cn } from '@/lib/utils'
import { Loading, PanelHead, Problem, quiet } from './parts'

type Draft = CoachPolicy['tiers']['standard']
const FIELD = 'h-11 rounded-[10px]'
const MIN_OUTPUT = 128
const MAX_OUTPUT = 4000

/** R4/Panel · Model (DEV-381 E14): the model Coach chats on, with the less-used settings folded under Advanced. */
export default function AgentModel({ onBack }: { onBack: () => void }) {
  const { data, error } = useCoachPolicy()
  return <div>
    <PanelHead title="Model" onBack={onBack} />
    {error ? <Problem>{errorMessage(error, 'Could not load the model.')}</Problem> : !data ? <Loading>Loading…</Loading> : <ModelForm key={JSON.stringify(data.tiers.standard)} policy={data} />}
  </div>
}

function ModelForm({ policy }: { policy: CoachPolicy }) {
  const { token, api, mutate } = useCoachPolicy()
  const saved = policy.tiers.standard
  const [draft, setDraft] = useState<Draft>(saved)
  const [advanced, setAdvanced] = useState(false)
  const [busy, setBusy] = useState(false)
  const key = policy.keys.find((item) => item.key_uuid === draft.key_uuid)
  const catalog = useSWR(token && key ? [COACH_POLICY_PATH, 'models', key.key_uuid, token] : null, () => coachAdminApi.models(key!.key_uuid, token))
  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(saved), [draft, saved])
  const set = (patch: Partial<CoachModelSettings>) => setDraft({ ...draft, settings: { ...draft.settings, ...patch } })

  async function save() {
    setBusy(true)
    try {
      await mutate(await api.update({ tiers: { standard: { key_uuid: draft.key_uuid, model: draft.model, settings: draft.settings } } }, token), { revalidate: false })
      toast.success('Saved to this agent’s unsaved changes.')
    } catch (reason) { toast.error(errorMessage(reason, 'Could not change the model.')) }
    finally { setBusy(false) }
  }

  return <div className="space-y-4">
    <LabeledField label="Key">{(id) => <Select value={draft.key_uuid} onValueChange={(value) => setDraft({ ...draft, key_uuid: value, model: value === saved.key_uuid ? saved.model : '' })}>
      <SelectTrigger id={id} className={FIELD}><SelectValue placeholder="Choose a key" /></SelectTrigger>
      <SelectContent>{policy.keys.map((item) => <SelectItem key={item.key_uuid} value={item.key_uuid}>{PROVIDER_NAMES[item.provider]} · {item.label}</SelectItem>)}</SelectContent>
    </Select>}</LabeledField>
    <LabeledField label="Model" hint={catalog.data?.models.find((model) => model.id === draft.model)?.description}>{(id) => <Select value={draft.model} onValueChange={(model) => setDraft({ ...draft, model })} disabled={!key}>
      <SelectTrigger id={id} className={FIELD}><SelectValue placeholder={key ? 'Choose a model' : 'Choose a key first'} /></SelectTrigger>
      <SelectContent>
        {catalog.data?.models.map((model) => <SelectItem key={model.id} value={model.id} disabled={model.available === false}>{model.name}</SelectItem>)}
        {draft.model && !catalog.data?.models.some((model) => model.id === draft.model) ? <SelectItem value={draft.model}>{draft.model}</SelectItem> : null}
      </SelectContent>
    </Select>}</LabeledField>
    <div>
      <div className="flex items-baseline justify-between"><label htmlFor="sandbox-max-output" className="text-[13px] font-semibold text-foreground">Max output</label><span className="text-[13px] tabular-nums text-muted-foreground">{draft.settings.max_output_tokens.toLocaleString()} tokens</span></div>
      <input id="sandbox-max-output" type="range" min={MIN_OUTPUT} max={MAX_OUTPUT} step={4} value={draft.settings.max_output_tokens} onChange={(event) => set({ max_output_tokens: Number(event.target.value) })}
        className="mt-2 w-full accent-[hsl(var(--brand))]" />
      <div className={cn(quiet, 'flex justify-between')}><span>{MIN_OUTPUT}</span><span>{MAX_OUTPUT.toLocaleString()}</span></div>
    </div>
    <button type="button" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)} className="flex items-center gap-1 text-[13px] font-semibold text-foreground">
      Advanced<ChevronDown aria-hidden className={cn('h-4 w-4 transition-transform', advanced && 'rotate-180')} />
    </button>
    {advanced ? key?.provider === 'anthropic'
      ? <Choice label="Thinking effort" value={draft.settings.thinking_effort} values={['default', 'low', 'medium', 'high', 'xhigh', 'max']} onChange={(value) => set({ thinking_effort: value as CoachModelSettings['thinking_effort'] })} />
      : <div className="space-y-4">
        <Choice label="Reasoning effort" value={draft.settings.reasoning_effort} values={['default', 'none', 'low', 'medium', 'high', 'xhigh']} onChange={(value) => set({ reasoning_effort: value as CoachModelSettings['reasoning_effort'] })} />
        <Choice label="Verbosity" value={draft.settings.verbosity} values={['default', 'low', 'medium', 'high']} onChange={(value) => set({ verbosity: value as CoachModelSettings['verbosity'] })} />
      </div> : null}
    {dirty ? <div className="flex justify-end gap-2 pt-1">
      <Button type="button" variant="ghost" size="sm" className="h-9 px-3 text-[13px]" disabled={busy} onClick={() => setDraft(saved)}>Undo</Button>
      <Button type="button" variant="outline" size="sm" className="h-9 px-4 text-[13px] font-semibold" disabled={busy || (Boolean(draft.key_uuid) && !draft.model)} onClick={() => void save()}>{busy ? 'Saving…' : 'Save'}</Button>
    </div> : null}
    <p className={quiet}>Background jobs use the live agent’s model.</p>
  </div>
}

function Choice({ label, value, values, onChange }: { label: string; value: string; values: string[]; onChange: React.Dispatch<string> }) {
  return <LabeledField label={label}>{(id) => <Select value={value} onValueChange={onChange}>
    <SelectTrigger id={id} className={cn(FIELD, 'capitalize')}><SelectValue /></SelectTrigger>
    <SelectContent>{values.map((option) => <SelectItem key={option} value={option} className="capitalize">{option}</SelectItem>)}</SelectContent>
  </Select>}</LabeledField>
}
