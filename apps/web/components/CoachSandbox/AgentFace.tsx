'use client'

import { useState } from 'react'
import useSWR from 'swr'
import toast from 'react-hot-toast'
import { Check } from 'lucide-react'
import { CoachFace } from '@components/Hub/library/CoachFace'
import { errorMessage, useCoachPolicy } from '@components/Admin/Platform/Coach/CoachShell'
import { coachFaceApi, coachFaceKeys, type CoachAvatarSetRow, type CoachAvatarSets } from '@services/coach/face'
import { cn } from '@/lib/utils'
import InThisSession, { ANY, useSandboxLog, usesOf } from './SandboxUsage'
import { Loading, PanelHead, Problem, card, quiet, sectionTitle, showLink } from './parts'

const COACH_PICKS = [['idle', 'Idle'], ['talk', 'Talk'], ['curious', 'Curious'], ['cheer', 'Cheer']] as const
const APP_PICKS = [['hello', 'Hello: first message'], ['thinking', 'Thinking: writing'], ['oops', 'Oops: an error'], ['proud', 'Proud: goal done']] as const
const faceCount = (set: CoachAvatarSetRow) => new Set([...Object.keys(set.sides?.dark || {}), ...Object.keys(set.sides?.light || {}), ...Object.keys(set.images || {})]).size

/** R4/Panel · Face (DEV-381, Face panel): the face set with Change, when Coach picks each of its faces, the faces the app picks, and this session's faces. */
export default function AgentFace({ onBack }: { onBack: () => void }) {
  const { data: policy, error, api, token, agent, mutate } = useCoachPolicy()
  const sets = useSWR<CoachAvatarSets>(token ? [coachFaceKeys.sets(), agent || 'live', token] : null, () => coachFaceApi.sets(token as string, agent))
  const log = useSandboxLog()
  const replies = log.data?.replies || []
  const [choosing, setChoosing] = useState(false)
  const active = sets.data?.sets.find((set) => set.active) || null
  const look = active ? active.sides : null

  async function choose(set: CoachAvatarSetRow | null) {
    try {
      if (set) await coachFaceApi.turnOn(set.set_uuid, token as string, agent)
      else if (active) await coachFaceApi.turnOff(active.set_uuid, token as string, agent)
      await Promise.all([sets.mutate(), mutate()])
      setChoosing(false)
    } catch (reason) { toast.error(errorMessage(reason, 'Could not change the face.')) }
  }

  async function saveRule(face: string, text: string) {
    if (!policy || text === policy.face_rules[face]) return
    try { await mutate(await api.update({ face_rules: { [face]: text } }, token), { revalidate: false }) }
    catch (reason) { toast.error(errorMessage(reason, 'Could not save when Coach picks it.')) }
  }

  const head = <PanelHead title="Face" onBack={onBack} />
  if (error || sets.error) return <div>{head}<Problem>{errorMessage(error || sets.error, 'Could not load the face.')}</Problem></div>
  if (!policy || !sets.data) return <div>{head}<Loading>Loading…</Loading></div>

  return <div>
    {head}
    <section aria-label="Face set" className={cn(card, 'p-4')}>
      <div className="flex items-center gap-3">
        <CoachFace emote="idle" size={44} set={look} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold text-foreground">{active?.name || 'Acorn'}</p>
          <p className={quiet}>Face set · {active ? `${faceCount(active)} faces` : 'the default faces'}</p>
        </div>
        <button type="button" className={showLink} aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>{choosing ? 'Close' : 'Change'}</button>
      </div>
      {choosing ? <ul className="mt-3 space-y-1 border-t border-border pt-3" aria-label="Face sets">
        <SetChoice name="Acorn" detail="The default faces" picked={!active} look={null} onPick={() => void choose(null)} />
        {sets.data.sets.map((set) => <SetChoice key={set.set_uuid} name={set.name} detail={set.missing_required.length ? `Missing ${set.missing_required.join(', ')}` : `${faceCount(set)} faces`}
          picked={set.active} look={set.sides} disabled={set.missing_required.length > 0} onPick={() => void choose(set)} />)}
      </ul> : null}
    </section>

    <h3 className={cn(sectionTitle, 'mb-2 mt-5')}>Coach picks</h3>
    <ul className="space-y-4">
      {COACH_PICKS.map(([face, label]) => {
        const used = usesOf('face', face, replies).length
        return <li key={face} className="flex items-start gap-3">
          <CoachFace emote={face} size={36} set={look} className="mt-0.5" />
          <div className="min-w-0 flex-1">
            <div className="mb-1.5 flex items-baseline justify-between gap-2">
              <span className="text-[15px] font-bold text-foreground">{label}</span>
              <span className={quiet}>Used {used}{face === 'idle' && replies.length ? ` of ${replies.length}` : ''}</span>
            </div>
            <Rule key={policy.face_rules[face]} face={face} label={label} value={policy.face_rules[face] || ''} onSave={(text) => void saveRule(face, text)} />
          </div>
        </li>
      })}
    </ul>

    <h3 className={cn(sectionTitle, 'mb-3 mt-6')}>The app picks</h3>
    <ul className="grid grid-cols-4 gap-2">
      {APP_PICKS.map(([face, label]) => <li key={face} className="flex flex-col items-center gap-1.5 text-center">
        <CoachFace emote={face} size={36} set={look} />
        <span className="text-xs leading-4 text-muted-foreground">{label}</span>
      </li>)}
    </ul>

    <InThisSession section="face" name={ANY} />
  </div>
}

function SetChoice({ name, detail, picked, look, disabled, onPick }: { name: string; detail: string; picked: boolean; look: CoachAvatarSetRow['sides'] | null; disabled?: boolean; onPick: () => void }) {
  return <li>
    <button type="button" disabled={disabled || picked} onClick={onPick} aria-pressed={picked}
      className={cn('flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-muted disabled:cursor-default', picked && 'bg-muted', disabled && 'opacity-55')}>
      <CoachFace emote="idle" size={32} set={look} />
      <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold text-foreground">{name}</span><span className="block text-xs leading-4 text-muted-foreground">{detail}</span></span>
      {picked ? <Check aria-label="In use" className="h-4 w-4 text-foreground" /> : null}
    </button>
  </li>
}

/** "When: …" — saved when the field loses focus; empty goes back to the default. */
function Rule({ face, label, value, onSave }: { face: string; label: string; value: string; onSave: React.Dispatch<string> }) {
  const [text, setText] = useState(value)
  return <label className="flex items-start gap-1 rounded-[10px] border border-border bg-card px-3 py-2 text-[15px] leading-5 focus-within:border-[hsl(var(--brand))]">
    <span className="text-foreground">When:</span>
    <textarea aria-label={`When Coach looks ${label.toLowerCase()}`} data-face={face} rows={1} maxLength={400} value={text} onChange={(event) => setText(event.target.value)}
      onBlur={() => onSave(text.trim())} className="field-sizing-content min-h-5 flex-1 resize-none bg-transparent text-foreground outline-none" />
  </label>
}
