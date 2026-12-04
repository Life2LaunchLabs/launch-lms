'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useOrg } from '@components/Contexts/OrgContext'
import { getUriWithOrg, routePaths } from '@services/config/config'
import { HubMemory, updateHubMemory } from '@services/hub/advisor'

import { tr } from '@/lib/tr'

/** The facts a learner's message corrected: the ones Coach changed and still knows the earlier words of. */
export function correctedMemories(memories: HubMemory[] | undefined): HubMemory[] {
  return (memories || []).filter((memory) => memory.previous_content && memory.content && memory.relationship !== 'deleted')
}

/**
 * Says what Coach changed in its memory after a correction in chat, what it was, and offers Undo (CH-43).
 * Undo puts the earlier words back as the learner's own edit.
 */
export default function HubMemoryChangeCard({ memory, orgId, accessToken }: { memory: HubMemory; orgId: number; accessToken: string }) {
  const org = useOrg() as { slug?: string } | null
  const [undone, setUndone] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const previous = memory.previous_content || ''

  const undo = async () => {
    setBusy(true)
    setError('')
    try {
      await updateHubMemory(orgId, memory.memory_uuid, previous, accessToken)
      setUndone(true)
    } catch {
      setError(tr('coach.memory.undo_failed', 'That couldn’t be undone. Try again, or fix it in What Coach remembers.'))
    } finally {
      setBusy(false)
    }
  }

  const link = 'rounded text-sm font-semibold text-brand hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50'
  return <aside aria-label={tr('coach.memory.updated_title', 'Updated in what Coach remembers')} className="rounded-2xl bg-brand-soft px-4 py-3.5" data-memory-change>
    <p className="text-xs font-bold uppercase tracking-[0.08em] text-brand-ink">{undone ? tr('coach.memory.changed_back_title', 'Changed back in what Coach remembers') : tr('coach.memory.updated_title', 'Updated in what Coach remembers')}</p>
    <p className="mt-1.5 text-[15px] font-semibold leading-[22px] text-foreground [word-break:break-word]">{undone ? previous : memory.content}</p>
    {undone ? null : <p className="mt-1 text-[13px] leading-[18px] text-muted-foreground [word-break:break-word]">{tr('coach.memory.was', 'Was: {{fact}}', { fact: previous })}</p>}
    {error ? <p role="alert" className="mt-1.5 text-[13px] text-destructive">{error}</p> : null}
    <div className="mt-2.5 flex items-center gap-4">
      {undone ? null : <button type="button" className={link} disabled={busy} onClick={() => void undo()}>{tr('coach.memory.undo', 'Undo')}</button>}
      {org?.slug ? <Link className={link} href={getUriWithOrg(org.slug, routePaths.owner.account.memory())}>{tr('coach.memory.see_all', 'See all')}</Link> : null}
    </div>
  </aside>
}
