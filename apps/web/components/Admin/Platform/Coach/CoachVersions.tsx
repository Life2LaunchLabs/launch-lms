'use client'

import React from 'react'
import toast from 'react-hot-toast'
import { Loader2, RotateCcw, Save, Undo2 } from 'lucide-react'
import { Button } from '@components/ui/button'
import { Textarea } from '@components/ui/textarea'
import { formatDateTime } from '@components/Admin/Platform/shared'
import type { CoachRelease, CoachReleases as Versions } from '@services/coach/admin'
import { Panel, errorMessage, useCoachPolicy } from './CoachShell'
import { RunBadge } from './CoachTestResults'

/**
 * An agent's versions (CO-9 R5, R7): its unsaved changes with Save as version and Discard, then each version,
 * newest first, with Roll back. For the live agent the current version is what learners get.
 */
export default function CoachVersions({ versions, live, onChanged }: { versions: Versions; live: boolean; onChanged: () => Promise<unknown> }) {
  const { token, api } = useCoachPolicy()
  const [note, setNote] = React.useState('')
  const [busy, setBusy] = React.useState<string | null>(null)
  const current = versions.current_number ?? versions.live_number
  const changes = versions.draft_changes

  async function run(key: string, action: () => Promise<unknown>, done: string, failed: string) {
    setBusy(key)
    try {
      await action()
      await onChanged()
      toast.success(done)
      return true
    } catch (reason) {
      toast.error(errorMessage(reason, failed))
      return false
    } finally {
      setBusy(null)
    }
  }

  async function save() {
    const next = (versions.releases[0]?.number ?? 0) + 1
    const reached = live ? ' Learners get it from their next conversation.' : ''
    if (await run('save', () => api.release(note, token), `Version ${next} saved.${reached}`, 'Could not save the version.')) setNote('')
  }

  function discard() {
    if (!current || !window.confirm(`Throw away the unsaved changes and go back to version ${current}?`)) return
    void run('discard', () => api.discardDraft(token), `Back to version ${current}.`, 'Could not discard the changes.')
  }

  function rollBack(item: CoachRelease) {
    const reached = live ? ' Learners get it from their next conversation.' : ''
    if (!window.confirm(`Make version ${item.number} current again?${reached} Unsaved changes stay as they are.`)) return
    void run(item.release_uuid, () => api.rollBack(item.release_uuid, token), `Version ${item.number} is current.`, 'Could not roll back.')
  }

  return (
    <Panel title="Versions" description={current ? `Version ${current} is current${live ? ' and is what learners get' : ''}.` : 'No version saved yet.'}>
      <div className="space-y-4">
        <div className="rounded-xl border border-black/10 p-3">
          <p className="text-sm font-bold text-gray-950">{changes.length ? `${changes.length === 1 ? '1 unsaved change' : `${changes.length} unsaved changes`}` : 'No unsaved changes'}</p>
          {changes.length ? <ChangeList changes={changes} /> : null}
          {changes.length ? (
            <div className="mt-3 space-y-2">
              <label htmlFor="coach-version-note" className="sr-only">Version note</label>
              <Textarea id="coach-version-note" rows={2} maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} placeholder="What this version is for (optional)" />
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" onClick={() => void save()} disabled={busy !== null}>{busy === 'save' ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}Save as version</Button>
                {current ? <Button type="button" size="sm" variant="outline" onClick={discard} disabled={busy !== null}><Undo2 size={14} />Discard</Button> : null}
              </div>
            </div>
          ) : null}
        </div>
        {versions.releases.length ? (
          <ol className="space-y-2">
            {versions.releases.map((item) => {
              const isCurrent = item.current ?? item.live
              return (
                <li key={item.release_uuid} className="rounded-xl border border-black/10 p-3">
                  <div className="flex flex-wrap items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-gray-950">
                        Version {item.number}
                        {isCurrent ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">Current</span> : null}
                        {item.tests ? <RunBadge run={item.tests} /> : null}
                      </p>
                      <p className="mt-0.5 text-xs text-gray-500">{formatDateTime(item.released_at)}{item.released_by ? ` · ${item.released_by}` : ''}</p>
                      {item.note ? <p className="mt-1 text-sm text-gray-800">{item.note}</p> : null}
                    </div>
                    {!isCurrent ? (
                      <Button type="button" variant="outline" size="sm" onClick={() => rollBack(item)} disabled={busy !== null}>
                        {busy === item.release_uuid ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />}Roll back
                      </Button>
                    ) : null}
                  </div>
                  {item.changes.length ? <details className="mt-1 text-sm"><summary className="cursor-pointer text-xs font-semibold text-gray-600">{item.changes.length === 1 ? '1 change' : `${item.changes.length} changes`}</summary><ChangeList changes={item.changes} /></details> : null}
                </li>
              )
            })}
          </ol>
        ) : null}
      </div>
    </Panel>
  )
}

function ChangeList({ changes }: { changes: string[] }) {
  return (
    <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-gray-800">
      {changes.map((change, index) => <li key={`${index}-${change}`}>{change}</li>)}
    </ul>
  )
}
