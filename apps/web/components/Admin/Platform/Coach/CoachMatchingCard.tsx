'use client'

import React from 'react'
import toast from 'react-hot-toast'
import { Loader2, Save } from 'lucide-react'
import { Button } from '@components/ui/button'
import { Input } from '@components/ui/input'
import { coachAdminApi, type CoachMatching } from '@services/coach/admin'
import { errorMessage, useCoachPolicy } from './CoachShell'

const DEFAULTS: CoachMatching = { min_similarity: 0.55, max_chars: 12000 }

/** CO-11 R2: how close a playbook must be to the learner's message, and the most playbook text Coach reads at once. */
export default function CoachMatchingCard({ matching }: { matching?: CoachMatching }) {
  const { mutate, token } = useCoachPolicy()
  const saved = matching || DEFAULTS
  const [draft, setDraft] = React.useState({ min_similarity: String(saved.min_similarity), max_chars: String(saved.max_chars) })
  const [busy, setBusy] = React.useState(false)
  const similarity = Number(draft.min_similarity)
  const chars = Number(draft.max_chars)
  const valid = draft.min_similarity !== '' && similarity >= 0 && similarity <= 1 && Number.isInteger(chars) && chars >= 500 && chars <= 60000
  const changed = similarity !== saved.min_similarity || chars !== saved.max_chars

  async function save() {
    setBusy(true)
    try {
      await coachAdminApi.update({ matching: { min_similarity: similarity, max_chars: chars } }, token)
      await mutate()
      toast.success('Matching saved to the draft.')
    } catch (error) {
      toast.error(errorMessage(error, 'Could not save matching.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="coach-matching" className="mt-6 rounded-xl border border-black/10 p-4">
      <h3 id="coach-matching" className="text-sm font-bold text-gray-950">Matching</h3>
      <p className="mt-1 text-xs leading-5 text-gray-500">Playbooks below the similarity stay out. Coach reads the closest first and stops before the next one would pass the character limit. Always playbooks go in whatever their size.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <label className="block"><span className="text-sm font-bold text-gray-900">Min similarity</span>
          <span className="block text-xs text-gray-500">0 to 1. Higher means closer matches only.</span>
          <Input type="number" inputMode="decimal" min={0} max={1} step={0.05} value={draft.min_similarity} onChange={(event) => setDraft((current) => ({ ...current, min_similarity: event.target.value }))} className="mt-1.5" /></label>
        <label className="block"><span className="text-sm font-bold text-gray-900">Max characters</span>
          <span className="block text-xs text-gray-500">500 to 60,000 characters of playbook text.</span>
          <Input type="number" inputMode="numeric" min={500} max={60000} step={500} value={draft.max_chars} onChange={(event) => setDraft((current) => ({ ...current, max_chars: event.target.value }))} className="mt-1.5" /></label>
        <Button type="button" onClick={() => void save()} disabled={busy || !valid || !changed}>{busy ? <Loader2 className="animate-spin" size={15} /> : <Save size={15} />}Save matching</Button>
      </div>
      {!valid ? <p role="alert" className="mt-2 text-xs font-semibold text-red-700">Similarity must be 0 to 1 and characters a whole number from 500 to 60,000.</p> : null}
    </section>
  )
}
