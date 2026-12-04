'use client'

import { useState } from 'react'
import { Button } from '@components/ui/button'
import { Input } from '@components/ui/input'
import { useAsk } from '@components/ui/ask-dialog'
import { deleteHubMemory, HubMemory, updateHubMemory } from '@services/hub/advisor'

import { tr } from '@/lib/tr'
type Props = {
  memories: HubMemory[]
  orgId: number
  accessToken: string
  /** Account: one card per kind of fact, as in What Coach remembers. Chat: a short plain list. */
  grouped?: boolean
  // eslint-disable-next-line no-unused-vars
  onChange: (memories: HubMemory[]) => void
}

const GROUPS: HubMemory['category'][] = ['background', 'preference', 'goal', 'constraint']

function groupLabel(category: HubMemory['category']) {
  return {
    background: tr('coach.memory.group_about_you', 'About you'),
    preference: tr('coach.memory.group_into', 'What you’re into'),
    goal: tr('coach.memory.group_goals', 'What you’re working toward'),
    constraint: tr('coach.memory.group_keep_in_mind', 'What to keep in mind'),
  }[category]
}

/** The words Coach uses to ask, once, before forgetting a fact (CH-42). */
export function forgetAsk(content: string) {
  return {
    title: tr('coach.memory.forget_title', 'Forget “{{fact}}”?', { fact: content }),
    body: tr('coach.memory.forget_body', 'Coach won’t pick this up again from your older chats. If you tell Coach again later, it’ll remember.'),
    action: tr('coach.memory.forget_it', 'Forget it'),
    cancel: tr('coach.memory.keep_it', 'Keep it'),
    danger: true,
  }
}

/** What Coach remembers, each fact with Edit; forgetting one asks once first (CH-41, CH-42). */
export default function HubMemoryItems({ memories, orgId, accessToken, grouped = false, onChange }: Props) {
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const ask = useAsk()

  const save = async (memory: HubMemory) => {
    const content = draft.trim()
    if (!content) return
    setBusy(memory.memory_uuid)
    setError('')
    try {
      const updated = await updateHubMemory(orgId, memory.memory_uuid, content, accessToken)
      onChange(memories.map((item) => item.memory_uuid === memory.memory_uuid ? { ...item, ...updated } : item))
      setEditing(null)
    } catch (requestError: any) {
      setError(requestError?.message || tr('lit.hub_memory_items.this_memory_could_not_be', 'This memory could not be updated.'))
    } finally {
      setBusy(null)
    }
  }

  const forget = async (memory: HubMemory) => {
    if (!await ask.confirm(forgetAsk(memory.content))) return
    setBusy(memory.memory_uuid)
    setError('')
    try {
      await deleteHubMemory(orgId, memory.memory_uuid, accessToken)
      onChange(memories.filter((item) => item.memory_uuid !== memory.memory_uuid))
      setEditing(null)
    } catch (requestError: any) {
      setError(requestError?.message || tr('lit.hub_memory_items.this_memory_could_not_be_2', 'This memory could not be deleted.'))
    } finally {
      setBusy(null)
    }
  }

  const row = (memory: HubMemory) => <li key={`${memory.memory_uuid}:${memory.version}:${memory.relationship || ''}`} className="px-4 py-3" data-memory-row>
    {editing === memory.memory_uuid ? <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); void save(memory) }}>
      <Input value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={500} autoFocus aria-label={tr('coach.memory.what_coach_remembers', 'What Coach remembers')} />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="ghost" className="mr-auto text-destructive hover:text-destructive" disabled={busy === memory.memory_uuid} onClick={() => void forget(memory)}>{tr('coach.memory.forget', 'Forget')}</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>{tr('coach.hub_memory_items.cancel', 'Cancel')}</Button>
        <Button type="submit" size="sm" disabled={busy === memory.memory_uuid || !draft.trim()}>{tr('coach.hub_memory_items.save', 'Save')}</Button>
      </div>
    </form> : <div className="flex items-start gap-3">
      <div className="min-w-0 flex-1">
        {grouped ? null : <p className="text-xs font-semibold text-muted-foreground">{groupLabel(memory.category)}</p>}
        {memory.content
          ? <p className="text-[15px] leading-[22px] text-foreground [word-break:break-word]">{memory.content}</p>
          : <p className="text-sm italic leading-5 text-muted-foreground">{tr('coach.hub_memory_items.deleted', 'A memory that has since been deleted or replaced. Its words are gone.')}</p>}
      </div>
      {memory.editable !== false ? <button type="button" onClick={() => { setEditing(memory.memory_uuid); setDraft(memory.content) }}
        aria-label={tr('coach.memory.edit_fact', 'Edit “{{fact}}”', { fact: memory.content })}
        className="shrink-0 rounded px-1 text-sm font-semibold leading-[22px] text-brand hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">{tr('coach.hub_memory_items.edit', 'Edit')}</button> : null}
    </div>}
  </li>

  const card = 'divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card'
  return (
    <div className="space-y-4">
      {error && <p className="px-1 text-sm text-destructive" role="alert">{error}</p>}
      {grouped
        ? GROUPS.filter((category) => memories.some((memory) => memory.category === category)).map((category) => <section key={category} aria-label={groupLabel(category)} className={card}>
          <h4 className="bg-card px-4 pb-2 pt-3 text-xs font-bold uppercase tracking-[0.08em] text-muted-foreground">{groupLabel(category)}</h4>
          <ul className="divide-y divide-border">{memories.filter((memory) => memory.category === category).map(row)}</ul>
        </section>)
        : <ul className={card}>{memories.map(row)}</ul>}
      {ask.dialog}
    </div>
  )
}
