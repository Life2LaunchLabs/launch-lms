'use client'

import React from 'react'
import toast from 'react-hot-toast'
import useSWR from 'swr'
import { FolderUp, Loader2, Plus, Trash2, Upload, X } from 'lucide-react'
import { Button } from '@components/ui/button'
import { Input } from '@components/ui/input'
import { CoachFace } from '@components/Hub/library/CoachFace'
import { COACH_EMOTES, COACH_STYLES, REQUIRED_EMOTES, type CoachEmote, type CoachStyle } from '@components/Hub/library/coachFaces'
import { coachFaceApi, coachFaceKeys, type CoachAvatarSetRow, type CoachAvatarSets, type CoachKitResult } from '@services/coach/face'
import { Panel, errorMessage, useCoachPolicy } from './CoachShell'

const EMOTE_LABELS: Record<CoachEmote, string> = {
  idle: 'Idle', talk: 'Talk', thinking: 'Thinking', cheer: 'Cheer', oops: 'Oops', hello: 'Hello', curious: 'Curious', proud: 'Proud',
}
const ACCEPT = 'image/png,image/jpeg,image/webp'
const KIT_ACCEPT = `${ACCEPT},.zip,application/zip`
/** Each style drawn on the kind of background it is for (DEV-352). */
const STYLE_INFO: Record<CoachStyle, { title: string; hint: string; surface: string }> = {
  dark: { title: 'Dark faces', hint: 'for light backgrounds', surface: 'bg-[#f4f5fa]' },
  light: { title: 'Light faces', hint: 'for dark backgrounds', surface: 'bg-[#0a0d2c]' },
}
const isRequired = (emote: CoachEmote) => (REQUIRED_EMOTES as readonly string[]).includes(emote)
const faceList = (emotes: CoachEmote[]) => emotes.map((emote) => EMOTE_LABELS[emote].toLowerCase()).join(', ')

/**
 * Coach's face (CH-50, CH-51, DEV-352): the default art pack (the acorn), and avatar sets a platform admin uploads.
 * A set has dark and light faces; Coach shows the ones that suit the learner's look, or the set's other style when
 * one is incomplete. A set can be turned on once one style has every required face; an optional face it leaves out
 * shows that style's idle.
 */
export default function CoachFaceSets() {
  const { token, agent, mutate: mutatePolicy } = useCoachPolicy()
  const { data, error, mutate: mutateSets } = useSWR<CoachAvatarSets>(token ? [coachFaceKeys.sets(), agent || 'live', token] : null, () => coachFaceApi.sets(token as string, agent))
  const mutate = () => Promise.all([mutateSets(), mutatePolicy()])
  const [name, setName] = React.useState('')
  const [creating, setCreating] = React.useState(false)
  const live = data?.sets.find((set) => set.active)

  async function create(event: React.FormEvent) {
    event.preventDefault()
    if (!token || !name.trim()) return
    setCreating(true)
    try {
      await coachFaceApi.create(name.trim(), token, agent)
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
      <Panel title="Face" description={live ? `This agent uses “${live.name}”. Turn it off to go back to the default art pack, the acorn. Changes wait in the agent's unsaved changes until Save as version.` : 'This agent uses the default art pack, the acorn: dark faces on the light side of a learner’s look, light faces on the dark side. Upload a set and use it for this agent; it reaches learners once the live agent saves a version with it.'}>
        <div className="space-y-2" aria-label="Default art pack">
          {COACH_STYLES.map((style) => <div key={style} className={`flex flex-wrap gap-3 rounded-xl p-3 ${STYLE_INFO[style].surface}`} aria-label={`${STYLE_INFO[style].title}, ${STYLE_INFO[style].hint}`}>
            {COACH_EMOTES.map((emote) => <figure key={emote} className="flex w-16 flex-col items-center gap-1">
              <CoachFace emote={emote} size={48} set={null} tone={style} />
              <figcaption className={`text-xs ${style === 'light' ? 'text-white/80' : 'text-[#4b5563]'}`}>{EMOTE_LABELS[emote]}</figcaption>
            </figure>)}
          </div>)}
        </div>
        <form onSubmit={create} className="mt-5 flex flex-wrap items-center gap-2 border-t pt-5">
          <label htmlFor="coach-face-new" className="sr-only">New set name</label>
          <Input id="coach-face-new" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} placeholder="Name a new set" className="h-9 w-64 max-w-full" />
          <Button type="submit" size="sm" disabled={creating || !name.trim()} className="gap-1.5">{creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}New set</Button>
        </form>
      </Panel>
      {error ? <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">The avatar sets could not be loaded. {(error as Error).message}</p>
        : !data ? <p role="status" className="text-sm text-gray-500">Loading the avatar sets…</p>
          : data.sets.map((set) => <SetPanel key={set.set_uuid} set={set} token={token as string} agent={agent} onChange={() => mutate()} />)}
    </div>
  )
}

function SetPanel({ set, token, agent, onChange }: { set: CoachAvatarSetRow; token: string; agent: string | null; onChange: () => Promise<unknown> }) {
  const [busy, setBusy] = React.useState<string | null>(null)
  const [name, setName] = React.useState(set.name)
  const [kit, setKit] = React.useState<CoachKitResult | null>(null)
  const kitFiles = React.useRef<HTMLInputElement>(null)
  const kitFolder = React.useRef<HTMLInputElement>(null)
  const missing = set.missing_required
  const half = !missing.length ? COACH_STYLES.find((style) => set.missing[style]?.length) : undefined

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

  const uploadKit = (list: FileList | null) => {
    const files = Array.from(list || [])
    if (!files.length) return
    setKit(null)
    void run('kit', async () => {
      const result = await coachFaceApi.uploadKit(set.set_uuid, files, token, agent)
      setKit(result)
      toast.success(`Added ${result.added.length} ${result.added.length === 1 ? 'face' : 'faces'}.`)
    })
  }
  const rename = () => name.trim() && name.trim() !== set.name ? run('rename', () => coachFaceApi.rename(set.set_uuid, name.trim(), token, agent)) : setName(set.name)
  const status = set.active ? <span className="inline-flex h-8 items-center rounded-full bg-emerald-100 px-2.5 text-xs font-bold text-emerald-800">This agent&apos;s face</span>
    : <span className="inline-flex h-8 items-center rounded-full bg-gray-200 px-2.5 text-xs font-bold text-gray-700">Off</span>

  return (
    <Panel
      title={set.name}
      description={missing.length ? `Needs ${faceList(missing)} before it can be turned on.`
        : half ? `Every required face is here. ${STYLE_INFO[half].title} ${set.missing[half].length === REQUIRED_EMOTES.length ? 'aren’t added' : `need ${faceList(set.missing[half])}`}, so learners see the ${half === 'dark' ? 'light' : 'dark'} faces everywhere.`
          : 'Every required face is here, in both styles.'}
      actions={<>
        {status}
        {set.active
          ? <Button type="button" size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => run('off', () => coachFaceApi.turnOff(set.set_uuid, token, agent), 'This agent goes back to the default art pack once you save a version.')}>Turn off</Button>
          : <Button type="button" size="sm" disabled={Boolean(busy) || missing.length > 0} onClick={() => run('on', () => coachFaceApi.turnOn(set.set_uuid, token, agent), `This agent uses “${set.name}” once you save a version.`)}>Use for this agent</Button>}
        <Button type="button" size="sm" variant="ghost" aria-label={`Delete ${set.name}`} disabled={Boolean(busy)} onClick={() => { if (window.confirm(`Delete “${set.name}” and its images?`)) void run('delete', () => coachFaceApi.remove(set.set_uuid, token)) }}><Trash2 className="h-4 w-4" /></Button>
      </>}
    >
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={`coach-face-name-${set.set_uuid}`} className="text-xs font-bold text-gray-600">Name</label>
        <Input id={`coach-face-name-${set.set_uuid}`} value={name} maxLength={120} onChange={(event) => setName(event.target.value)} onBlur={() => void rename()} onKeyDown={(event) => { if (event.key === 'Enter') (event.target as HTMLInputElement).blur() }} className="h-8 w-64 max-w-full" />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-gray-300 p-3">
        <p className="mr-auto text-sm text-gray-700"><span className="font-bold text-gray-950">Upload a kit</span> · files named by face, like light/idle.png and dark/idle.png, a folder of them or a .zip</p>
        <input ref={kitFiles} type="file" multiple accept={KIT_ACCEPT} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(event) => { uploadKit(event.target.files); event.target.value = '' }} />
        <input ref={kitFolder} type="file" multiple className="sr-only" tabIndex={-1} aria-hidden="true" {...{ webkitdirectory: '' }} onChange={(event) => { uploadKit(event.target.files); event.target.value = '' }} />
        <Button type="button" size="sm" variant="outline" className="gap-1.5" disabled={Boolean(busy)} onClick={() => kitFiles.current?.click()}>{busy === 'kit' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}Files or .zip</Button>
        <Button type="button" size="sm" variant="outline" className="gap-1.5" disabled={Boolean(busy)} onClick={() => kitFolder.current?.click()}><FolderUp className="h-4 w-4" />Folder</Button>
      </div>
      {kit?.skipped.length ? <div role="status" className="mt-2 rounded-xl bg-amber-100 p-3 text-xs leading-5 text-amber-900">
        <p className="font-bold">Left out {kit.skipped.length} {kit.skipped.length === 1 ? 'file' : 'files'}:</p>
        <ul className="mt-1 list-disc pl-4">{kit.skipped.slice(0, 8).map((skip, index) => <li key={index}>{skip.file}: {skip.reason}</li>)}</ul>
      </div> : null}
      {COACH_STYLES.map((style) => <section key={style} className="mt-4" aria-label={`${STYLE_INFO[style].title}, ${STYLE_INFO[style].hint}`}>
        <h4 className="text-sm font-bold text-gray-950">{STYLE_INFO[style].title} <span className="font-normal text-gray-500">· {STYLE_INFO[style].hint}</span></h4>
        <ul className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {COACH_EMOTES.map((emote) => <EmoteSlot key={emote} emote={emote} style={style} src={set.sides?.[style]?.[emote]} required={isRequired(emote)} busy={busy === `${style}/${emote}`}
            onUpload={(file) => run(`${style}/${emote}`, () => coachFaceApi.upload(set.set_uuid, emote, style, file, token, agent))}
            onRemove={() => run(`${style}/${emote}`, () => coachFaceApi.removeImage(set.set_uuid, emote, style, token, agent))} />)}
        </ul>
      </section>)}
      <p className="mt-3 text-xs leading-5 text-gray-500">Square images, at least 240 pixels, up to 5 MB (PNG, JPEG or WebP). An optional face left out shows that style’s idle. A file named without light or dark goes with the dark faces.</p>
    </Panel>
  )
}

function EmoteSlot({ emote, style, src, required, busy, onUpload, onRemove }: { emote: CoachEmote; style: CoachStyle; src?: string; required: boolean; busy: boolean; onUpload: (file: File) => void; onRemove: () => void }) { // eslint-disable-line no-unused-vars
  const input = React.useRef<HTMLInputElement>(null)
  const label = `${style} ${EMOTE_LABELS[emote].toLowerCase()}`
  return (
    <li className="flex flex-col items-center gap-2 rounded-xl border border-black/10 p-3">
      <div className={`grid size-20 place-items-center overflow-hidden rounded-xl ${src ? STYLE_INFO[style].surface : 'border-2 border-dashed border-gray-300'}`}>
        {busy ? <Loader2 className="h-5 w-5 animate-spin text-gray-500" aria-label="Saving" />
          : src ? <img src={src} alt="" className="size-full object-contain" />
            : <span className="text-[11px] font-semibold text-gray-500">{required ? 'Required' : 'Uses idle'}</span>}
      </div>
      <p className="text-sm font-bold text-gray-950">{EMOTE_LABELS[emote]} <span className="font-normal text-gray-500">{required ? '' : '· optional'}</span></p>
      <div className="flex gap-1">
        <input ref={input} type="file" accept={ACCEPT} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) onUpload(file) }} />
        <Button type="button" size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" disabled={busy} onClick={() => input.current?.click()} aria-label={`${src ? 'Replace' : 'Upload'} ${label}`}><Upload className="h-3.5 w-3.5" />{src ? 'Replace' : 'Upload'}</Button>
        {src ? <Button type="button" size="sm" variant="ghost" className="h-7 px-2" disabled={busy} onClick={onRemove} aria-label={`Remove ${label}`}><X className="h-3.5 w-3.5" /></Button> : null}
      </div>
    </li>
  )
}
