'use client'

import React from 'react'
import { Plus, Trash } from '@phosphor-icons/react'
import { Button } from '@components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@components/ui/dialog'
import { Textarea } from '@components/ui/textarea'
import { Input } from '@components/ui/input'
import { MOODS, MoodFace, moodLabel, type Mood } from '@components/Plans/threshold-parts'
import { CoachFace } from '@components/Hub/library/CoachFace'
import { sheetLook } from '@components/Goals/phases/planning/PlanThisPhase'
import type { Attached, ThresholdCheckIn, ThresholdQuestion } from '@services/life/thresholds'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'

export const Sheet = ({ open, onClose, title, lead, children }: { open: boolean; onClose: () => void; title: string; lead?: string; children: React.ReactNode }) =>
  <Dialog open={open} onOpenChange={(next) => { if (!next) onClose() }}>
    <DialogContent className={cn(sheetLook, 'max-w-[420px] gap-4')}>
      <div className="grid gap-1 pr-10">
        <DialogTitle className="text-2xl font-extrabold">{title}</DialogTitle>
        {lead ? <DialogDescription className="font-semibold">{lead}</DialogDescription> : <DialogDescription className="sr-only">{title}</DialogDescription>}
      </div>
      {children}
    </DialogContent>
  </Dialog>

/** TR-06: a mood any day, and a short note if they want. */
export function CheckInSheet({ open, onClose, onSave }: { open: boolean; onClose: () => void; onSave: (mood: Mood, note: string) => Promise<void> }) { // eslint-disable-line no-unused-vars
  const [mood, setMood] = React.useState<Mood | null>(null)
  const [note, setNote] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  React.useEffect(() => { if (open) { setMood(null); setNote('') } }, [open])
  const save = async () => { if (!mood) return; setBusy(true); try { await onSave(mood, note) } finally { setBusy(false) } }
  return <Sheet open={open} onClose={onClose} title={tr('plans.threshold.check_in_title', 'How are you feeling about it today?')}>
    <div role="radiogroup" aria-label={tr('plans.threshold.mood', 'Your mood')} className="flex justify-between gap-1">
      {MOODS.map((m) => <button key={m} type="button" role="radio" aria-checked={mood === m} onClick={() => setMood(m)}
        className={cn('flex flex-1 flex-col items-center gap-1 rounded-2xl border-2 py-2 text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand', mood === m ? 'border-foreground bg-muted' : 'border-transparent')}>
        <MoodFace mood={m} size={36} /><span>{moodLabel(m)}</span>
      </button>)}
    </div>
    <label className="grid gap-1.5 text-sm font-bold">{tr('plans.threshold.note', 'Anything on your mind? (optional)')}
      <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} className="font-normal" />
    </label>
    <Button onClick={() => void save()} disabled={!mood || busy}>{tr('plans.threshold.save_check_in', 'Check in')}</Button>
  </Sheet>
}

/** One past check-in, with its note. */
export function CheckInView({ checkIn, onClose }: { checkIn: ThresholdCheckIn | null; onClose: () => void }) {
  return <Sheet open={!!checkIn} onClose={onClose} title={checkIn ? new Date(checkIn.on).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }) : ''}>
    {checkIn ? <div className="flex items-center gap-3"><MoodFace mood={checkIn.mood} size={44} /><p className="text-sm">{checkIn.note || moodLabel(checkIn.mood)}</p></div> : null}
  </Sheet>
}

export interface AttachChoice extends Attached { detail?: string }

/** TR-07: a question, its short typed answer, and a resource or an insight attached if they want. */
export function QuestionSheet({ open, question, attachable, onClose, onSave, onRemove }: {
  open: boolean
  /** Null to add a new question. */
  question: ThresholdQuestion | null
  attachable: AttachChoice[]
  onClose: () => void
  onSave: (text: string, answer: string, attached: Attached | null) => Promise<void> // eslint-disable-line no-unused-vars
  onRemove?: () => Promise<void>
}) {
  const [text, setText] = React.useState('')
  const [answer, setAnswer] = React.useState('')
  const [attached, setAttached] = React.useState<Attached | null>(null)
  const [busy, setBusy] = React.useState(false)
  React.useEffect(() => { if (open) { setText(question?.text || ''); setAnswer(question?.answer || ''); setAttached(question?.attached || null) } }, [open, question])
  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn() } finally { setBusy(false) } }
  return <Sheet open={open} onClose={onClose} title={question ? tr('plans.threshold.your_question', 'Your question') : tr('plans.threshold.new_question', 'What do you need to know?')}>
    <label className="grid gap-1.5 text-sm font-bold">{tr('plans.threshold.question', 'Question')}
      <Input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} className="font-normal" autoFocus={!question} />
    </label>
    <label className="grid gap-1.5 text-sm font-bold">{tr('plans.threshold.answer', 'What you found out')}
      <Textarea value={answer} onChange={(e) => setAnswer(e.target.value)} maxLength={1000} rows={3} className="font-normal" placeholder={tr('plans.threshold.answer_hint', 'A few words is enough')} />
    </label>
    {attachable.length || attached ? <fieldset className="grid gap-1.5">
      <legend className="mb-1.5 text-sm font-bold">{tr('plans.threshold.attach', 'Where you found it (optional)')}</legend>
      <div className="flex flex-wrap gap-1.5">
        {[...(attached && !attachable.some((a) => a.key === attached.key) ? [attached] : []), ...attachable].map((a) => {
          const on = attached?.key === a.key
          return <button key={`${a.kind}:${a.key}`} type="button" aria-pressed={on} onClick={() => setAttached(on ? null : { kind: a.kind, key: a.key, title: a.title })}
            className={cn('max-w-full truncate rounded-full border px-3 py-1.5 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-brand', on ? 'border-foreground bg-foreground text-background' : 'border-border bg-card')}>
            {a.kind === 'insight' ? '✦ ' : ''}{a.title}
          </button>
        })}
      </div>
    </fieldset> : null}
    <div className="flex flex-wrap items-center gap-2">
      <Button onClick={() => void run(() => onSave(text.trim(), answer.trim(), attached))} disabled={!text.trim() || busy}>{question ? tr('plans.threshold.save', 'Save') : tr('plans.threshold.add_it', 'Add it')}</Button>
      {question && onRemove ? <Button variant="ghost" onClick={() => void run(onRemove)} disabled={busy}><Trash size={16} aria-hidden="true" />{tr('plans.threshold.remove', 'Remove')}</Button> : null}
    </div>
  </Sheet>
}

/** TR-12, TR-13: add a goal to finish before the move: one the chosen option suggests, one already in the phase, or a new one. */
export function GoalSheet({ open, onClose, ideas, phaseGoals, onIdea, onPick, onOwn }: {
  open: boolean
  onClose: () => void
  ideas: string[]
  phaseGoals: { goal_uuid: string; title: string }[]
  onIdea: (title: string) => Promise<void> // eslint-disable-line no-unused-vars
  onPick: (goalUuid: string) => Promise<void> // eslint-disable-line no-unused-vars
  onOwn: () => void
}) {
  const [busy, setBusy] = React.useState(false)
  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn() } finally { setBusy(false) } }
  const row = 'flex w-full items-center gap-3 rounded-2xl border border-border bg-card px-3.5 py-3 text-left text-sm font-semibold transition-colors hover:bg-muted disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-brand'
  return <Sheet open={open} onClose={onClose} title={tr('plans.threshold.add_goal_title', 'A goal for the move')} lead={tr('plans.threshold.add_goal_lead', 'What do you need to get done before it comes?')}>
    {ideas.length ? <div className="grid gap-1.5"><p className="text-xs font-bold text-muted-foreground">{tr('plans.threshold.from_choice', 'From your choice')}</p>
      {ideas.map((idea) => <button key={idea} type="button" disabled={busy} className={row} onClick={() => void run(() => onIdea(idea))}><Plus size={16} weight="bold" aria-hidden="true" /><span className="min-w-0 flex-1">{idea}</span></button>)}
    </div> : null}
    {phaseGoals.length ? <div className="grid gap-1.5"><p className="text-xs font-bold text-muted-foreground">{tr('plans.threshold.already_have', 'Goals you already have')}</p>
      {phaseGoals.map((g) => <button key={g.goal_uuid} type="button" disabled={busy} className={row} onClick={() => void run(() => onPick(g.goal_uuid))}><Plus size={16} weight="bold" aria-hidden="true" /><span className="min-w-0 flex-1">{g.title}</span></button>)}
    </div> : null}
    <Button variant="surface" className="w-fit" onClick={onOwn}>{tr('plans.threshold.make_own', 'Make my own goal')}</Button>
  </Sheet>
}

/** TR-10: set an option aside with why, or bring it back; options themselves change on the map. */
export function OptionSheet({ option, onClose, onSetAside, mapHref }: {
  option: { id: string; title: string; setAside?: string | null } | null
  onClose: () => void
  onSetAside: (reason: string | null) => Promise<void> // eslint-disable-line no-unused-vars
  mapHref: string
}) {
  const [reason, setReason] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  React.useEffect(() => { setReason('') }, [option?.id])
  const run = async (value: string | null) => { setBusy(true); try { await onSetAside(value) } finally { setBusy(false) } }
  return <Sheet open={!!option} onClose={onClose} title={option?.title || ''}>
    {option?.setAside ? <>
      <p className="text-sm">{tr('plans.threshold.set_aside_because', 'You set it aside: {{reason}}', { reason: option.setAside })}</p>
      <Button onClick={() => void run(null)} disabled={busy} className="w-fit">{tr('plans.threshold.bring_back', 'Bring it back')}</Button>
    </> : <>
      <label className="grid gap-1.5 text-sm font-bold">{tr('plans.threshold.why_aside', 'Not for you? Say why, and it stays on your list, crossed off.')}
        <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} className="font-normal" placeholder={tr('plans.threshold.why_aside_hint', 'Costs more than my budget')} />
      </label>
      <Button variant="surface" onClick={() => void run(reason.trim())} disabled={!reason.trim() || busy} className="w-fit">{tr('plans.threshold.set_aside', 'Set it aside')}</Button>
    </>}
    <a href={mapHref} className="w-fit text-[13px] font-bold text-brand underline-offset-2 hover:underline">{tr('plans.threshold.change_on_map', 'Change it on my map')}</a>
  </Sheet>
}

/** TR-14: a few words for future you. */
export function LookBackSheet({ open, text, onClose, onSave }: { open: boolean; text: string; onClose: () => void; onSave: (text: string) => Promise<void> }) { // eslint-disable-line no-unused-vars
  const [value, setValue] = React.useState(text)
  React.useEffect(() => { if (open) setValue(text) }, [open, text])
  return <Sheet open={open} onClose={onClose} title={tr('plans.threshold.look_back', 'Looking back, what helped most?')}>
    <Textarea value={value} onChange={(e) => setValue(e.target.value)} maxLength={2000} rows={4} placeholder={tr('plans.threshold.look_back_hint', 'A few words for future you')} />
    <Button onClick={() => void onSave(value.trim())} className="w-fit">{tr('plans.threshold.save', 'Save')}</Button>
  </Sheet>
}

/** TR-14: the way on from the celebration. Wrapped in a div so DialogContent's `[&>button]:text-white` (meant for its
 *  close button) can't turn this label white on the white pill. */
export function CelebrationAction({ onDone }: { onDone: () => void }) {
  return <div className="mt-[60px]">
    <button type="button" onClick={onDone} className="rounded-[28px] bg-white px-6 py-3.5 text-[15px] font-bold text-[#10191e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">{tr('plans.threshold.see_threshold', 'See my threshold')}</button>
  </div>
}

/** TR-14: the full-screen moment when the last threshold goal is done. */
export function Celebration({ open, phaseTitle, next, onDone }: { open: boolean; phaseTitle: string; next?: string | null; onDone: () => void }) {
  return <Dialog open={open} onOpenChange={(value) => { if (!value) onDone() }}>
    <DialogContent className="inset-0 left-0 top-0 flex h-dvh max-h-none w-full max-w-none translate-x-0 translate-y-0 flex-col items-center justify-start gap-[18px] rounded-none border-0 bg-[#2b5be0] px-8 pb-16 pt-[120px] text-center text-white [&>button]:text-white">
      <CoachFace emote="cheer" size={88} />
      <DialogTitle className="text-[40px] font-extrabold leading-tight">{tr('plans.threshold.did_it', 'You did it.')}</DialogTitle>
      <div className="grid max-w-[420px] gap-3">
        <DialogDescription className="text-lg font-bold text-white">{tr('plans.threshold.did_it_line', 'Every goal for leaving {{phase}} is done.', { phase: phaseTitle.toLowerCase() })}</DialogDescription>
        <p className="text-[15px]">{tr('plans.threshold.did_it_body', 'You noticed the change, worked out your options, chose one, and got ready. That’s a lot.')}</p>
        {next ? <p className="text-sm font-semibold">{next}</p> : null}
      </div>
      <CelebrationAction onDone={onDone} />
    </DialogContent>
  </Dialog>
}
