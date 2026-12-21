'use client'

import React from 'react'
import { useRouter } from 'next/navigation'
import useSWR, { mutate, type KeyedMutator } from 'swr'
import toast from 'react-hot-toast'
import { ArrowRight } from 'lucide-react'
import { CoachFace } from '@components/Hub/library/CoachFace'
import { Button } from '@components/ui/button'
import { useHub } from '@components/Hub/HubContext'
import { useOrg } from '@components/Contexts/OrgContext'
import useGoalCoachSession from '@components/Goals/edit/useGoalCoachSession'
import { getUriWithOrg } from '@services/config/config'
import { actOnCoachNote, catchUpCoach, checkInLine, takeFirstLook, coachNotesUrl, type CoachNote, type CoachNoteAction, type GoalCoachNotes } from '@services/goals/coachNotes'
import { isGoalsKey } from '@services/goals/goals'
import { goalSuggestionsKey } from '@services/hub/advisor'
import { swrFetcher } from '@services/utils/ts/requests'

import { tr } from '@/lib/tr'
/** Coach's open notes on one goal and its check-in schedule; only the goal's owner has any. */
export function useGoalCoachNotes(goalUuid?: string, token?: string) {
  return useSWR<GoalCoachNotes>(goalUuid && token ? coachNotesUrl(goalUuid) : null, (url: string) => swrFetcher(url, token), { revalidateOnFocus: true, shouldRetryOnError: false })
}

let caughtUp = ''

/**
 * Coach catches up when the learner arrives: check-ins that came due while they were away run
 * now, once per visit, and the goals refresh to show any new notes.
 */
export function useCoachCatchUp(token?: string) {
  React.useEffect(() => {
    if (!token || caughtUp === token) return
    caughtUp = token
    catchUpCoach(token)
      .then(({ checked_in }) => { if (checked_in) void mutate((key: unknown) => isGoalsKey(key)) })
      .catch(() => undefined)
  }, [token])
}

/**
 * A new goal gets Coach's first look once the bar shows it: a note, and suggested steps on the goal.
 * It runs again when the learner changes the goal before opening the note.
 */
function useFirstLook(goalUuid: string, data: GoalCoachNotes | undefined, orgId: number | undefined, token: string | undefined, refresh: KeyedMutator<GoalCoachNotes>) {
  const [looking, setLooking] = React.useState(false)
  const asked = React.useRef('')
  const due = Boolean(data?.first_look_due && orgId && token)
  React.useEffect(() => {
    const key = `${goalUuid}:${(data?.notes || []).map((note) => note.note_uuid).join(',')}`
    if (!due || asked.current === key) return
    asked.current = key
    setLooking(true)
    takeFirstLook(goalUuid, orgId!, token)
      .then((notes) => { void refresh(notes, { revalidate: false }); void mutate((swrKey: unknown) => Array.isArray(swrKey) && swrKey[0] === goalSuggestionsKey(orgId!, goalUuid)) })
      .catch(() => undefined)
      .finally(() => setLooking(false))
  }, [due, goalUuid, orgId, token, data?.notes, refresh])
  return looking
}

/**
 * One line under a goal's header: what Coach noticed, or when it checks in next.
 * Opening it shows the notes as cards in the Coach chat, where their actions run.
 */
export function GoalCoachBar({ goalUuid, token, quiet = false }: {
  goalUuid: string; token?: string
  /** Only when Coach has a note: a learner's own one-checklist goal drops the first-look and check-in line, and shows
   * Coach's suggested steps as ideas instead (New goal round 1). The first look still runs. */
  quiet?: boolean
}) {
  const hub = useHub()
  const org = useOrg() as { id?: number } | null
  const { data, mutate: refresh } = useGoalCoachNotes(goalUuid, token)
  const looking = useFirstLook(goalUuid, data, org?.id, token, refresh)
  if (!data || (quiet && !(data.notes || []).length)) return null
  const notes = data.notes || []
  const line = looking && !notes.length ? tr('lit.coach_notes.coach_is_taking_a_first', 'Coach is taking a first look…') : notes.length ? notes[0].title : checkInLine(data)
  return <button type="button" onClick={() => hub?.open()} disabled={!hub} aria-label={notes.length ? tr('goals.coach_notes.coach_has_value_line', 'Coach has {{value}}: {{line}}', { value: notes.length === 1 ? 'a note' : `${notes.length} notes`, line }) : line}
    className="mt-3 flex min-h-11 w-full items-center gap-2 rounded-2xl border border-border/70 bg-card px-4 py-2.5 text-left text-xs text-muted-foreground shadow-xs transition hover:bg-muted/60 hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
    {/* The goal page's Coach bar shows Coach's face, like every other Coach line there (DEV-361). */}
    <span className="flex size-5 shrink-0 items-center justify-center" aria-hidden="true"><CoachFace emote="idle" size={20} /></span>
    <span className={notes.length ? 'min-w-0 flex-1 truncate font-semibold text-foreground' : 'min-w-0 flex-1 truncate'}>{line}</span>
    {notes.length ? <span className="flex shrink-0 items-center gap-1 font-semibold">{notes.length === 1 ? tr('goals.coach_notes.1_note', '1 note') : `${notes.length} notes`}<ArrowRight size={13} aria-hidden="true" /></span> : null}
  </button>
}

function NoteCard({ note, busy, onAct }: { note: CoachNote; busy: boolean; onAct: (action: CoachNoteAction) => void }) { // eslint-disable-line no-unused-vars
  const [main, ...rest] = note.actions
  return <article aria-label={tr('goals.coach_notes.coach_s_note_title', 'Coach’s note: {{title}}', { title: note.title })} className="space-y-2 rounded-2xl border border-border/70 bg-card/40 px-4 py-3">
    {/* Coach's note cards show Coach's face, like the panel header (DEV-382). */}
    <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"><span className="flex size-4 shrink-0 items-center justify-center" aria-hidden="true"><CoachFace emote="idle" size={16} /></span>{note.goal_title}</p>
    <h3 className="text-sm font-semibold">{note.title}</h3>
    {note.body ? <p className="text-sm text-muted-foreground">{note.body}</p> : null}
    <div className="flex flex-wrap gap-2 pt-1">
      {main ? <Button type="button" size="sm" className="h-8 text-xs" disabled={busy} onClick={() => onAct(main)}>{main.label}</Button> : null}
      {rest.map((action) => <Button key={action.id} type="button" size="sm" variant="ghost" className="h-8 text-xs" disabled={busy} onClick={() => onAct(action)}>{action.label}</Button>)}
    </div>
  </article>
}

/**
 * Coach's notes on the goal in view, as cards in the chat. Each action runs in place:
 * ask sends its prompt here, session starts Coach's session on the goal, step opens it.
 */
export function CoachNoteCards({ goalUuid, orgslug, token, disabled = false, onAsk }: {
  goalUuid: string; orgslug: string; token?: string; disabled?: boolean
  onAsk: (prompt: string, note: CoachNote) => void // eslint-disable-line no-unused-vars
}) {
  const router = useRouter()
  const hub = useHub()
  const { data, mutate: refresh } = useGoalCoachNotes(goalUuid, token)
  const notes = data?.notes || []
  const coach = useGoalCoachSession({ goal_uuid: goalUuid, title: notes[0]?.goal_title || '' }, token)
  const [busy, setBusy] = React.useState(false)
  if (!notes.length) return null

  const run = async (note: CoachNote, action: CoachNoteAction) => {
    setBusy(true)
    try {
      await actOnCoachNote(note.goal_uuid, note.note_uuid, action.id, token)
      await refresh()
      void mutate((key: unknown) => isGoalsKey(key))
      if (action.kind === 'ask' && action.prompt) onAsk(action.prompt, note)
      else if (action.kind === 'session') await coach.start(action.prompt)
      else if (action.kind === 'step' && action.step_uuid) {
        router.push(getUriWithOrg(orgslug, `/plans/${encodeURIComponent(note.goal_uuid)}?step=${encodeURIComponent(action.step_uuid)}`))
        if (window.matchMedia('(max-width: 767px)').matches) hub?.tuck()
      }
    } catch (error: any) {
      toast.error(error?.message || tr('goals.coach_notes.that_note_couldn_t_be', 'That note couldn’t be updated.'))
    } finally {
      setBusy(false)
    }
  }

  return <section aria-label={tr('goals.coach_notes.coach_s_notes', 'Coach’s notes')} className="space-y-3">
    {notes.map((note) => <NoteCard key={note.note_uuid} note={note} busy={busy || disabled} onAct={(action) => void run(note, action)} />)}
  </section>
}
