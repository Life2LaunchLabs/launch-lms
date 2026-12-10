'use client'

import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X } from '@phosphor-icons/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { BeatRow, CoachFace, CoachFollowUpChip, CoachLine, CoachReplyBar } from '@components/Hub/library'
import type { AskBeat, CoachScript } from '@services/coach/activityScript'
import { tr } from '@/lib/tr'
import { MomentScreen } from './BeatCanvas'
import PreviewCard from './PreviewCard'
import { answer, answerText, current, done, enter, next, progress, quickReply, say, start, type PlayState } from './previewPlayer'
import { answersOf } from './script'
import ResultCard from '../result/ResultCard'
import ResultMoment from '../result/ResultMoment'
import { SelectField } from './fields'

/** The sample learners Preview plays as (Design's proposal for CH-90). */
export const sampleLearners = () => [
  { key: 'maya', label: tr('coach.preview.sample_maya', 'Maya, 15 · new to planning') },
  { key: 'jordan', label: tr('coach.preview.sample_jordan', 'Jordan, 17 · knows what they want') },
  { key: 'sam', label: tr('coach.preview.sample_sam', 'Sam, 16 · short answers') },
]

/** The learner's screen in Preview: a moment full screen, or the thread with the chat bar (CH-72 to CH-75). */
function Player({ script, state, setState }: { script: CoachScript; state: PlayState; setState: (state: PlayState) => void }) { // eslint-disable-line no-unused-vars
  const beat = current(script, state)
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { const box = end.current?.parentElement; if (box) box.scrollTop = box.scrollHeight }, [state.thread.length])
  if (state.finished || !beat) {
    return <div className="grid h-full place-items-center p-8 text-center"><div><CoachFace emote="cheer" size={96} />
      <p className="mt-3 text-[17px] font-bold">{tr('coach.preview.finished', 'That’s the end of the script.')}</p>
      <p className="text-[13px] text-muted-foreground">{tr('coach.preview.finished_hint', 'Restart, or jump to any beat.')}</p></div></div>
  }
  if (beat.kind === 'moment' && beat.moment === 'end' && script.result.sections.length) {
    return <ResultMoment mode="ended" heading={beat.heading} face={beat.face} button={beat.button} onButton={() => setState(next(script, state))}
      card={<ResultCard result={script.result} script={script} answers={state.answers} />} />
  }
  if (beat.kind === 'moment') return <MomentScreen beat={beat} onButton={() => setState(next(script, state))} className="h-full" />
  const beatsById = Object.fromEntries(script.beats.map((item) => [item.id, item]))
  const lastCard = [...state.thread].reverse().find((item) => item.kind === 'card')
  return <div className="flex h-full flex-col">
    <div className="flex items-center gap-3 px-4 pt-4">
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-foreground/10" role="progressbar" aria-label={tr('coach.preview.progress', 'Progress')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress(script, state) * 100)}>
        <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${progress(script, state) * 100}%` }} />
      </div>
    </div>
    <div className="px-4 pt-3"><CoachFace emote="talk" size={44} /></div>
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3" aria-live="polite">
      {state.thread.map((item) => {
        if (item.kind === 'coach') return <CoachLine key={item.id} className="mr-8 text-[15px] leading-[21px]">{item.text}</CoachLine>
        if (item.kind === 'learner') return <p key={item.id} className="ml-10 rounded-[18px] bg-brand px-3.5 py-2.5 text-[14px] leading-5 text-white [word-break:break-word]">{item.text}</p>
        if (item.kind === 'note') return <p key={item.id} className="mr-8 rounded-xl border border-dashed border-border px-3 py-2 text-[12.5px] italic text-muted-foreground">{item.text}</p>
        const owner = beatsById[item.beatId]
        if (item.kind === 'media') return owner?.kind === 'teach' && owner.media ? <div key={item.id} className="overflow-hidden rounded-[18px] border-2 border-border">
          {owner.media.kind === 'picture' ? <img src={owner.media.url} alt={owner.media.alt || ''} className="w-full object-cover" /> : <video src={owner.media.url} controls className="w-full" />}</div> : null
        if (owner?.kind !== 'ask') return null
        return <PreviewCard key={item.id} beat={owner as AskBeat} value={state.answers[owner.id]} filled={item.filled}
          comment={typeof state.answers[`${owner.id}:comment`] === 'string' ? state.answers[`${owner.id}:comment`] as string : undefined}
          live={owner.id === beat.id && item.id === lastCard?.id} onAnswer={(value) => setState(answer(state, owner.id, value))}
          onComment={(text) => setState(answer(state, `${owner.id}:comment`, text))} onDone={() => setState(done(script, state))} />
      })}
      <div ref={end} />
    </div>
    <div className="space-y-2 px-4 pb-4">
      {beat.kind === 'teach' && beat.quick_replies.length ? <div className="flex flex-wrap gap-2" role="group" aria-label={tr('coach.follow_ups', 'Things you could say next')}>
        {beat.quick_replies.map((reply) => <CoachFollowUpChip key={reply.label} label={reply.label} onClick={() => setState(quickReply(script, state, reply.label, reply.moves_on))} />)}
      </div> : null}
      <CoachReplyBar onSend={(text) => setState(say(script, state, text))} placeholder={tr('coach.preview.message_coach', 'Message Coach')} />
    </div>
  </div>
}

/**
 * Preview (CH-90): opens over the builder and plays the activity as a sample learner. Jump to any beat, restart, and
 * watch answers fill in. It all happens in this window; nothing is saved to a real learner. Mount it to open it, so
 * each opening starts from the top.
 */
export default function PreviewOverlay({ open, onOpenChange, script, title }: { open: boolean; onOpenChange: (open: boolean) => void; script: CoachScript; title: string }) { // eslint-disable-line no-unused-vars
  const [learner, setLearner] = useState('maya')
  const [state, setState] = useState<PlayState>(() => start(script))
  const asks = useMemo(() => answersOf(script), [script])
  const restart = () => setState(start(script))
  return <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/45" />
      <DialogPrimitive.Content className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-card outline-none md:inset-x-[max(1rem,calc(50vw-520px))] md:inset-y-[50px] md:rounded-[28px]" data-coach-preview>
        <header className="flex items-center gap-3 border-b border-border px-6 py-4">
          <DialogPrimitive.Title className="min-w-0 flex-1 truncate text-[18px] font-bold tracking-[-0.02em]">{tr('coach.preview.title', 'Preview · {{title}}', { title })}</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">{tr('coach.preview.description', 'Play the activity as a sample learner. Nothing is saved.')}</DialogPrimitive.Description>
          <button type="button" onClick={restart} className="rounded-lg px-2 py-1 text-[13px] font-extrabold uppercase tracking-[0.08em] text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand">{tr('coach.preview.restart', 'Restart')}</button>
          <DialogPrimitive.Close aria-label={tr('coach.preview.close', 'Close preview')} className="rounded-full p-1 hover:bg-foreground/[0.06] focus-visible:outline-2 focus-visible:outline-brand"><X size={22} weight="bold" aria-hidden="true" /></DialogPrimitive.Close>
        </header>
        <div className="grid min-h-0 flex-1 overflow-y-auto md:grid-cols-[minmax(0,1fr)_340px] md:grid-rows-[minmax(0,1fr)] md:overflow-hidden">
          <div className="flex justify-center bg-foreground/[0.03] p-4 md:min-h-0 md:p-8">
            <div className="h-[560px] w-full max-w-[360px] overflow-hidden rounded-[24px] border border-border bg-background shadow-[0_8px_24px_rgba(0,0,0,0.08)] md:h-auto md:max-h-[760px] md:self-stretch" data-coach-activity>
              <Player script={script} state={state} setState={setState} />
            </div>
          </div>
          <aside className="flex flex-col gap-6 border-t border-border p-5 md:overflow-y-auto md:border-l md:border-t-0">
            <SelectField label={tr('coach.preview.try_as', 'Try it as')} value={learner} onChange={(value) => { setLearner(value); restart() }} options={sampleLearners().map((item) => ({ value: item.key, label: item.label }))} />
            <div>
              <h3 className="mb-1.5 text-[15px] font-semibold">{tr('coach.preview.jump_to', 'Jump to')}</h3>
              <ol className="flex flex-col gap-0.5">{script.beats.map((beat, index) => <li key={beat.id}>
                <BeatRow kind={beat.kind} title={beat.title || tr('coach.builder.untitled_beat', 'Untitled beat')} selected={index === state.at && !state.finished} onSelect={() => setState(enter(script, state, index))} />
              </li>)}</ol>
            </div>
            <div>
              <h3 className="mb-1.5 text-[15px] font-semibold">{tr('coach.preview.answers', 'Answers so far')}</h3>
              {asks.length ? <dl className="space-y-1.5 rounded-xl border border-border bg-foreground/[0.03] p-3 text-[13px]">
                {asks.map((row) => <div key={row.beat_id} className="flex gap-2"><dt className="min-w-0 flex-1 font-semibold [word-break:break-word]">{row.question}</dt><dd className="max-w-[50%] text-muted-foreground [word-break:break-word]">{answerText(state.answers[row.beat_id])}</dd></div>)}
              </dl> : <p className="text-[13px] text-muted-foreground">{tr('coach.preview.no_questions', 'This script asks nothing yet.')}</p>}
            </div>
          </aside>
        </div>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  </DialogPrimitive.Root>
}
