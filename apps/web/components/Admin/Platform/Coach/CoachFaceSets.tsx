'use client'

import React from 'react'
import toast from 'react-hot-toast'
import useSWR from 'swr'
import { Loader2, Plus, Trash2, Upload, X } from 'lucide-react'
import { Button } from '@components/ui/button'
import { Input } from '@components/ui/input'
import { useLHSession } from '@components/Contexts/LHSessionContext'
import { CoachFace } from '@components/Hub/library/CoachFace'
import { COACH_EMOTES, DEFAULT_COACH_SET, REQUIRED_EMOTES, type CoachEmote } from '@components/Hub/library/coachFaces'
import { coachFaceApi, coachFaceKeys, type CoachAvatarSetRow, type CoachAvatarSets } from '@services/coach/face'
import { Panel, errorMessage } from './CoachShell'

const EMOTE_LABELS: Record<CoachEmote, string> = {
  idle: 'Idle', talk: 'Talk', thinking: 'Thinking', cheer: 'Cheer', oops: 'Oops', hello: 'Hello', curious: 'Curious', proud: 'Proud',
}
const ACCEPT = 'image/png,image/jpeg,image/webp'

/**
 * Coach's face (CH-50, CH-51): the default art pack, and avatar sets a platform admin uploads. A set can be turned on
 * only with every required face; an optional face it leaves out shows the set's idle.
 */
export default function CoachFaceSets() {
  const session = useLHSession() as any
  const token: string | undefined = session?.data?.tokens?.access_token
  const { data, error, mutate } = useSWR<CoachAvatarSets>(token ? [coachFaceKeys.sets(), token] : null, () => coachFaceApi.sets(token as string))
  const [name, setName] = React.useState('')
  const [creating, setCreating] = React.useState(false)
  const live = data?.sets.find((set) => set.active)

  async function create(event: React.FormEvent) {
    event.preventDefault()
    if (!token || !name.trim()) return
    setCreating(true)
    try {
      await coachFaceApi.create(name.trim(), token)
      setName('')
      await mutate()
    } catch (problem) {
      toast.error(errorMessage(problem, 'The set could not be made.'))
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="space-y-4">
      <Panel title="Coach's face" description={live ? `Learners see “${live.name}”. Turn it off to bring back the default art pack.` : 'Learners see the default art pack. Upload a set and turn it on to change Coach’s face everywhere.'}>
        <div className="flex flex-wrap gap-3" aria-label="Default art pack">
          {COACH_EMOTES.map((emote) => <figure key={emote} className="flex w-16 flex-col items-center gap-1">
            <CoachFace emote={emote} size={48} set={DEFAULT_COACH_SET} />
            <figcaption className="text-xs text-gray-600">{EMOTE_LABELS[emote]}</figcaption>
          </figure>)}
        </div>
        <form onSubmit={create} className="mt-5 flex flex-wrap items-center gap-2 border-t pt-5">
          <label htmlFor="coach-face-new" className="sr-only">New set name</label>
          <Input id="coach-face-new" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} placeholder="Name a new set" className="h-9 w-64 max-w-full" />
          <Button type="submit" size="sm" disabled={creating || !name.trim()} className="gap-1.5">{creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}New set</Button>
        </form>
      </Panel>
      {error ? <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">The avatar sets could not be loaded. {(error as Error).message}</p>
        : !data ? <p role="status" className="text-sm text-gray-500">Loading the avatar sets…</p>
          : data.sets.map((set) => <SetPanel key={set.set_uuid} set={set} token={token as string} onChange={() => mutate()} />)}
    </div>
  )
}

function SetPanel({ set, token, onChange }: { set: CoachAvatarSetRow; token: string; onChange: () => Promise<unknown> }) {
  const [busy, setBusy] = React.useState<string | null>(null)
  const [name, setName] = React.useState(set.name)
  const missing = set.missing_required

  async function run(label: string, action: () => Promise<unknown>, done?: string) {
    setBusy(label)
    try {
      await action()
      await onChange()
      if (done) toast.success(done)
    } catch (problem) {
      toast.error(errorMessage(problem, 'That didn’t work. Try again.'))
    } finally {
      setBusy(null)
    }
  }

  const rename = () => name.trim() && name.trim() !== set.name ? run('rename', () => coachFaceApi.rename(set.set_uuid, name.trim(), token)) : setName(set.name)
  const status = set.active ? <span className="inline-flex h-8 items-center rounded-full bg-emerald-100 px-2.5 text-xs font-bold text-emerald-800">On for learners</span>
    : <span className="inline-flex h-8 items-center rounded-full bg-gray-200 px-2.5 text-xs font-bold text-gray-700">Off</span>

  return (
    <Panel
      title={set.name}
      description={missing.length ? `Needs ${missing.map((emote) => EMOTE_LABELS[emote].toLowerCase()).join(', ')} before it can be turned on.` : 'Every required face is here.'}
      actions={<>
        {status}
        {set.active
          ? <Button type="button" size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => run('off', () => coachFaceApi.turnOff(set.set_uuid, token), 'Learners see the default art pack again.')}>Turn off</Button>
          : <Button type="button" size="sm" disabled={Boolean(busy) || missing.length > 0} onClick={() => run('on', () => coachFaceApi.turnOn(set.set_uuid, token), `Learners see “${set.name}” now.`)}>Turn on</Button>}
        <Button type="button" size="sm" variant="ghost" aria-label={`Delete ${set.name}`} disabled={Boolean(busy)} onClick={() => { if (window.confirm(`Delete “${set.name}” and its images?`)) void run('delete', () => coachFaceApi.remove(set.set_uuid, token)) }}><Trash2 className="h-4 w-4" /></Button>
      </>}
    >
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={`coach-face-name-${set.set_uuid}`} className="text-xs font-bold text-gray-600">Name</label>
        <Input id={`coach-face-name-${set.set_uuid}`} value={name} maxLength={120} onChange={(event) => setName(event.target.value)} onBlur={() => void rename()} onKeyDown={(event) => { if (event.key === 'Enter') (event.target as HTMLInputElement).blur() }} className="h-8 w-64 max-w-full" />
      </div>
      <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {COACH_EMOTES.map((emote) => <EmoteSlot key={emote} emote={emote} src={set.images[emote]} required={(REQUIRED_EMOTES as readonly string[]).includes(emote)} busy={busy === emote}
          onUpload={(file) => run(emote, () => coachFaceApi.upload(set.set_uuid, emote, file, token))}
          onRemove={() => run(emote, () => coachFaceApi.removeImage(set.set_uuid, emote, token), set.active && (REQUIRED_EMOTES as readonly string[]).includes(emote) ? 'That face was required, so the set is off and learners see the default art pack.' : undefined)} />)}
      </ul>
      <p className="mt-3 text-xs leading-5 text-gray-500">Square images, at least 240 pixels, up to 5 MB (PNG, JPEG or WebP). An optional face left out shows the set’s idle.</p>
    </Panel>
  )
}

function EmoteSlot({ emote, src, required, busy, onUpload, onRemove }: { emote: CoachEmote; src?: string; required: boolean; busy: boolean; onUpload: (file: File) => void; onRemove: () => void }) { // eslint-disable-line no-unused-vars
  const input = React.useRef<HTMLInputElement>(null)
  return (
    <li className="flex flex-col items-center gap-2 rounded-xl border border-black/10 p-3">
      <div className={`grid size-20 place-items-center overflow-hidden rounded-xl ${src ? 'bg-gray-50' : 'border-2 border-dashed border-gray-300'}`}>
        {busy ? <Loader2 className="h-5 w-5 animate-spin text-gray-500" aria-label="Saving" />
          : src ? <img src={src} alt="" className="size-full object-contain" />
            : <span className="text-[11px] font-semibold text-gray-500">{required ? 'Required' : 'Uses idle'}</span>}
      </div>
      <p className="text-sm font-bold text-gray-950">{EMOTE_LABELS[emote]} <span className="font-normal text-gray-500">{required ? '' : '· optional'}</span></p>
      <div className="flex gap-1">
        <input ref={input} type="file" accept={ACCEPT} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) onUpload(file) }} />
        <Button type="button" size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" disabled={busy} onClick={() => input.current?.click()} aria-label={`${src ? 'Replace' : 'Upload'} ${EMOTE_LABELS[emote].toLowerCase()}`}><Upload className="h-3.5 w-3.5" />{src ? 'Replace' : 'Upload'}</Button>
        {src ? <Button type="button" size="sm" variant="ghost" className="h-7 px-2" disabled={busy} onClick={onRemove} aria-label={`Remove ${EMOTE_LABELS[emote].toLowerCase()}`}><X className="h-3.5 w-3.5" /></Button> : null}
      </div>
    </li>
  )
}
