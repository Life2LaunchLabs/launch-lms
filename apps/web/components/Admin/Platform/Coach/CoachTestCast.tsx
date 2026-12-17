'use client'

import React from 'react'
import { coachAdminApi, type CoachCastPerson } from '@services/coach/admin'

/**
 * Who the test's learner is (C-11): someone from the demo cast, or a learner written for this test.
 * A cast learner is read as they stand at each run, so the test follows edits to that demo user.
 */
export default function CoachTestCast({ value, token, onPick }: { value: string; token?: string; onPick: React.Dispatch<string> }) {
  const [cast, setCast] = React.useState<CoachCastPerson[] | null>(null)
  React.useEffect(() => {
    let live = true
    coachAdminApi.cast(token).then((answer) => { if (live) setCast(answer.cast) }).catch(() => { if (live) setCast([]) })
    return () => { live = false }
  }, [token])
  const picked = cast?.find((person) => person.handle === value)
  return (
    <div className="space-y-2">
      <label className="block text-sm"><span className="font-bold text-gray-900">Who</span>
        <select aria-label="Who the learner is" value={value} onChange={(event) => onPick(event.target.value)} className="mt-2 block w-full rounded-lg border border-black/15 bg-white px-3 py-2 text-sm">
          <option value="">Write a learner for this test</option>
          {(cast || []).map((person) => (
            <option key={person.handle} value={person.handle}>{`${person.first_name} ${person.last_name}`.trim()}{person.role_line ? ` · ${person.role_line}` : ''}</option>
          ))}
          {value && cast && !picked ? <option value={value}>{value} (no longer in the cast)</option> : null}
        </select>
      </label>
      {value ? (
        <p className="rounded-lg bg-gray-50 px-3 py-2 text-xs leading-5 text-gray-600">
          {picked
            ? `From the demo cast. Each run uses ${picked.first_name}'s profile and goals as they are then: ${picked.goal_count === 1 ? '1 goal' : `${picked.goal_count} goals`}, ${picked.knows_chars.toLocaleString()} characters Coach can read.`
            : cast ? 'This person is no longer in the demo cast, so runs use what the test last showed.' : 'Loading the cast…'}
        </p>
      ) : null}
    </div>
  )
}
