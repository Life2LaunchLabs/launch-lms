'use client'

import { X } from '@phosphor-icons/react'
import { useRouter } from 'next/navigation'
import { useEffect, useState, type Dispatch } from 'react'
import toast from 'react-hot-toast'
import { useSWRConfig } from 'swr'
import { useLHSession } from '@components/Contexts/LHSessionContext'
import { CoachFace, CoachFollowUpChip, CoachLine, CoachReplyBar, GalleryButton } from '@components/Hub/library'
import { CoachWorking, useLiveLines } from './LiveLines'
import type { AnswerValue, AskBeat } from '@services/coach/activityScript'
import { actInCoachThread, type CoachThreadView, type ThreadAction, type ThreadEvent } from '@services/coach/activityThread'
import { getUriWithOrg } from '@services/config/config'
import { isGoalsKey } from '@services/goals/goals'
import { uploadMediaAsset } from '@services/media/library'
import { tr } from '@/lib/tr'
import { useOnScreenKeyboard } from '@/lib/onScreenKeyboard'
import { MomentScreen } from '../builder/BeatCanvas'
import PreviewCard from '../builder/PreviewCard'
import ResultCard from '../result/ResultCard'
import ResultMoment from '../result/ResultMoment'
import { MadeMoment, WentBox } from './Made'
import StaffAnswers from './StaffAnswers'
import { LineActions, LookCard } from './ThreadExtras'
import ThreadGallery, { type RenderHostCard } from './ThreadGallery'
import { anchorOf, useThreadReveal, useTurnAnchor } from './useThreadReveal'
import { chatPlaceholder, currentBeat, galleryEntries, latestFace, liveCardEntry } from './threadModel'

type Draft = { value?: AnswerValue; comment?: string }
const madeOn = (iso: string) => { const date = new Date(iso); return Number.isNaN(date.valueOf()) ? undefined : date.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }) }

/**
 * A coach activity as the learner plays it (CO-8): a moment full screen, else one thread under Coach with the chat bar
 * at the bottom (CH-73 to CH-75), and the gallery of every card so far (CH-82, CH-88). Finished, it opens on the
 * result kept on the plan, with Do it again (CH-89). Staff who can see the plan see the same, without playing.
 */
/** Played outside a plan (Welcome, GS-1): who it talks to, and what happens on close, skip and finish. */
export type ThreadHost = {
  perform: (body: ThreadAction | { action: 'pass' }, onEvent?: Dispatch<ThreadEvent>) => Promise<CoachThreadView> // eslint-disable-line no-unused-vars
  onClose: () => void
  onFinished: (view: CoachThreadView) => void // eslint-disable-line no-unused-vars
  closeLabel: string
  /** Cards of the host's own (card type "host"), drawn by the host; `onKeep` keeps the value and moves on. */
  renderCard?: RenderHostCard
}

/** A coach activity, played or opened again. Its parts take Launch salmon in the Launch look (DEV-356, looks.css). */
export default function CoachActivityThread(props: { orgslug: string; initial: CoachThreadView; host?: ThreadHost }) {
  return <div className="contents" data-coach-activity><ActivityThread {...props} /></div>
}

function ActivityThread({ orgslug, initial, host }: { orgslug: string; initial: CoachThreadView; host?: ThreadHost }) {
  const router = useRouter()
  const { mutate } = useSWRConfig()
  const session = useLHSession() as any
  const token: string | undefined = session.data?.tokens?.access_token
  const userId = Number(session.data?.user?.id)
  const [view, setView] = useState(initial)
  const stream = useLiveLines()
  const [busy, setBusy] = useState(false)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [gallery, setGallery] = useState(false)
  // Just finished with something kept: say what it made and where it went before leaving (CH-16).
  const [justMade, setJustMade] = useState(false)
  // Where the latest turn starts: it scrolls to the top of the thread as it comes in.
  const [anchor, setAnchor] = useState<string | undefined>(undefined)
  // Moment page rule: nothing is focused on arrival, and while the keyboard is up the thread fits above it.
  const [typing, setTyping] = useState(false)
  const keyboard = useOnScreenKeyboard(typing)
  const { script, state, result, can_play: canPlay } = view
  const goalHref = getUriWithOrg(orgslug, `/plans/${encodeURIComponent(view.goal.goal_uuid)}`)
  // CH-11: the activity's name and the goal it belongs to, always in view.
  const eyebrow = view.goal.title ? `${view.activity.title} · ${view.goal.title}` : view.activity.title

  const act = async (body: ThreadAction | { action: 'pass' }) => {
    if (!token || busy) return null
    setBusy(true)
    // DEV-380: what the learner said shows at once, and Coach's words as they're written.
    const said = 'text' in body && body.text ? body.text : ''
    stream.start(said)
    if (said) setAnchor(stream.PENDING)
    try {
      const before = view.state?.thread.length || 0
      const next = host ? await host.perform(body, stream.onEvent) : await actInCoachThread(view.goal.goal_uuid, view.step.step_uuid, body as ThreadAction, token, stream.onEvent)
      if ((next.state?.thread.length || 0) > before) setAnchor(anchorOf(next.state?.thread || [], before))
      stream.stop()
      setView(next)
      if (host && next.state?.finished) host.onFinished(next)
      // What Coach put on the card wins over what was tapped but not kept.
      if (body.action === 'say') setDrafts({})
      return next
    } catch (error: any) {
      stream.stop()
      toast.error(error?.message || tr('coach.activity.something_went_wrong', 'That didn’t go through. Try again.'))
      return null
    } finally { setBusy(false) }
  }

  // Opening the step starts the thread the first time.
  useEffect(() => { if (canPlay && !state && !result) void act({ action: 'start' }) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const reveal = useThreadReveal(state?.thread || [], stream.lines, busy)
  const { box: scroller, end, room } = useTurnAnchor(anchor, reveal.shown, reveal.typing?.text.length || 0)

  const leave = host ? host.onClose : () => { void mutate((key) => isGoalsKey(key)); router.push(goalHref) }
  const beat = currentBeat(script, state)
  const answers = { ...(state?.answers || {}) }
  for (const [beatId, draft] of Object.entries(drafts)) {
    if (draft.value !== undefined) answers[beatId] = draft.value
    if (draft.comment !== undefined) answers[`${beatId}:comment`] = draft.comment
  }
  const entries = galleryEntries(state?.thread || [])
  const top = entries[0]
  const topBeat = top ? script.beats.find((item) => item.id === top.beatId) : undefined
  const topPicture = topBeat?.kind === 'teach' && topBeat.media?.kind === 'picture' ? topBeat.media.url : undefined
  const keep = (beatId: string, change: Draft) => setDrafts((current) => ({ ...current, [beatId]: { ...current[beatId], ...change } }))
  const upload = token && Number.isFinite(userId) ? async (file: File) => (await uploadMediaAsset({ type: 'user', id: userId }, 'image', file, token, file.name)).url : undefined

  /** Done on a card: what's on it is kept first, then the card moves on, or comes down marked Updated (CH-79, CH-91). */
  const finishCard = async (beatId: string, draft: Draft | undefined) => {
    if (draft && (draft.value !== undefined || draft.comment !== undefined)) {
      if (!await act({ action: 'answer', beat_id: beatId, ...(draft.value !== undefined ? { value: draft.value } : {}), ...(draft.comment !== undefined ? { comment: draft.comment } : {}) })) return
    }
    if (await act({ action: 'done', beat_id: beatId })) setDrafts((current) => { const next = { ...current }; delete next[beatId]; return next })
  }

  const gallerySheet = <ThreadGallery open={gallery} onOpenChange={setGallery} entries={entries} script={script} answers={answers} onPicture={upload}
    canChange={(beatId) => canPlay && !!state && !state.finished && beatId !== beat?.id && script.beats.find((item) => item.id === beatId)?.kind === 'ask' && answers[beatId] !== undefined}
    onChanged={(beatId, value, comment) => finishCard(beatId, { value, comment })} renderCard={host?.renderCard} />
  const galleryButton = entries.length ? <GalleryButton count={entries.length} thumb={topPicture ? 'picture' : 'question'} pictureSrc={topPicture} onOpen={() => setGallery(true)} /> : null

  // Staff see the learner's answers, side questions and what it made (CH-19).
  if (!canPlay && view.answers) {
    return <StaffAnswers title={view.activity.title} goalTitle={view.goal.title} name={view.learner_name} answers={view.answers} finishedOn={result ? madeOn(result.made_on) : undefined} onBack={leave} />
  }
  if (justMade && result?.went?.length) return <MadeMoment eyebrow={eyebrow} name={view.learner_name || ''} went={result.went} onLeave={leave} />
  // Finished: the result kept on the plan, opened again (CH-89).
  if ((!state || state.finished) && result) {
    return <div className="mx-auto h-[100dvh] max-w-[480px]">
      <ResultMoment mode="reopened" heading={view.activity.title} madeOn={madeOn(result.made_on)} onBack={leave} galleryCount={entries.length} onGallery={() => setGallery(true)}
        card={<><ResultCard result={result.result} script={script} answers={result.answers} />{result.went?.length ? <div className="mt-4"><WentBox went={result.went} /></div> : null}</>}
        button={canPlay ? undefined : tr('coach.result.back_to_plan', 'Back to the plan')} onButton={canPlay ? () => void act({ action: 'again' }) : leave} />
      {gallerySheet}
    </div>
  }
  if (!state) {
    return <div className="grid h-[100dvh] place-items-center p-8 text-center"><div><CoachFace emote="idle" size={88} />
      <p className="mt-3 text-[17px] font-bold">{canPlay ? tr('coach.activity.starting', 'Getting things ready…') : tr('coach.activity.not_started', 'They haven’t started this yet.')}</p>
      {!canPlay ? <button type="button" onClick={leave} className="mt-4 text-[15px] font-semibold text-brand underline-offset-4 hover:underline">{tr('coach.result.back_to_plan', 'Back to the plan')}</button> : null}</div></div>
  }
  if (beat?.kind === 'moment') {
    // Played outside a plan, the host takes it from the end (act told it); there's no plan to go back to.
    const moveOn = canPlay ? async () => { const next = await act({ action: 'next' }); if (host) return; if (next?.state?.finished && next.result?.went?.length) setJustMade(true); else if (next?.state?.finished) { toast.success(tr('goals.goal_activity_player.step_done_nice_work', 'Step done. Nice work.')); leave() } } : undefined
    if (beat.moment === 'end' && script.result.sections.length) {
      return <div className="mx-auto h-[100dvh] max-w-[480px]">
        <ResultMoment mode="ended" heading={beat.heading} face={beat.face} button={beat.button} onButton={moveOn} galleryCount={entries.length} onGallery={() => setGallery(true)}
          card={<ResultCard result={script.result} script={script} answers={answers} />} />
        {gallerySheet}
      </div>
    }
    return <MomentScreen beat={beat} onButton={moveOn} eyebrow={eyebrow} className="h-[100dvh]" />
  }

  const live = liveCardEntry(script, state)
  const last = state.thread[state.thread.length - 1]
  const beatsById = Object.fromEntries(script.beats.map((item) => [item.id, item]))
  return <div className="mx-auto flex h-[100dvh] max-w-[640px] flex-col bg-background" data-coach-thread
    style={keyboard.height ? { position: 'fixed', insetInline: 0, top: keyboard.top, height: keyboard.height, zIndex: 50 } : undefined}>
    <header className="px-4 pt-4 md:px-6">
      <div className="flex items-center gap-3">
        <button type="button" onClick={leave} aria-label={host?.closeLabel || tr('coach.activity.close', 'Close')} className="grid size-10 place-items-center rounded-full hover:bg-foreground/[0.06] focus-visible:outline-2 focus-visible:outline-brand"><X size={22} weight="bold" aria-hidden="true" /></button>
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-foreground/10" role="progressbar" aria-label={tr('coach.preview.progress', 'Progress')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(state.progress * 100)}>
          <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${state.progress * 100}%` }} />
        </div>
        {host && beat?.kind === 'ask' && (beat.card.type as string) !== 'host' ? <button type="button" onClick={() => void act({ action: 'pass' })} disabled={busy}
          className="text-[14px] font-semibold text-muted-foreground hover:text-foreground">{tr('coach_onboarding.skip', 'Skip')}</button> : null}
      </div>
      <p className="mt-3 truncate text-[12px] font-extrabold uppercase tracking-[0.08em] text-muted-foreground" data-activity-eyebrow>{eyebrow}</p>
      <div className="mt-2 flex items-center justify-between"><CoachFace emote={stream.face || latestFace(state.thread)} size={56} />{galleryButton}</div>
    </header>
    {/* A quiet scroll bar; each new turn scrolls to the top, with room under it while Coach types (Henry, 2026-12-08). */}
    <div ref={scroller} className="relative min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3 scrollbar-subtle md:px-6" aria-live="polite">
      {state.thread.slice(0, reveal.shown).map((item, position) => {
        const pop = reveal.isNew(position) ? 'motion-safe:animate-[coach-pop_.26s_cubic-bezier(.2,1.2,.4,1)_both]' : ''
        if (item.kind === 'coach') return <div key={item.id} data-thread-item={item.id}><CoachLine className="mr-10 w-fit max-w-[85%] text-[17px] leading-[23px]">{item.text}</CoachLine></div>
        if (item.kind === 'learner') return <p key={item.id} data-thread-item={item.id} className={`ml-auto w-fit max-w-[80%] rounded-[18px] bg-brand px-3.5 py-2.5 text-[15px] leading-5 text-white [word-break:break-word] ${pop}`}>{item.text}</p>
        if (item.kind === 'look') return <div key={item.id} data-thread-item={item.id} className={pop}><LookCard orgslug={orgslug} resource={item.resource} /></div>
        const owner = beatsById[item.beat_id]
        if (item.kind === 'media') return owner?.kind === 'teach' && owner.media ? <div key={item.id} data-thread-item={item.id} className={`overflow-hidden rounded-[20px] border-2 border-border bg-card p-2.5 ${pop}`}>
          {owner.media.kind === 'picture' ? <img src={owner.media.url} alt={owner.media.alt || ''} className="w-full rounded-[14px] object-cover" /> : <video src={owner.media.url} controls className="w-full rounded-[14px]" />}</div> : null
        if (owner?.kind !== 'ask') return null
        const isLive = canPlay && item.id === live
        const commentKey = `${owner.id}:comment`
        if ((owner.card.type as string) === 'host' && host?.renderCard) return <div key={item.id} data-thread-item={item.id} className={pop}>
          {host.renderCard({ beatId: owner.id, live: isLive, value: answers[owner.id], onKeep: async (value) => { await finishCard(owner.id, { value: value as AnswerValue }) } })}</div>
        return <div key={item.id} data-thread-item={item.id} className={pop}><PreviewCard beat={owner as AskBeat} live={isLive} mark={item.mark} value={answers[owner.id]} onPicture={upload}
          comment={typeof answers[commentKey] === 'string' ? answers[commentKey] as string : undefined}
          onAnswer={(value) => keep(owner.id, { value })} onComment={(text) => keep(owner.id, { comment: text })}
          onDone={() => void finishCard(owner.id, drafts[owner.id])} doneLabel={item.mark && owner.card.type !== 'own_words' ? tr('coach.activity.continue', 'Continue') : undefined} /></div>
      })}
      {stream.pending && reveal.shown >= state.thread.length ? <p data-thread-item={stream.PENDING} className="ml-auto w-fit max-w-[80%] rounded-[18px] bg-brand px-3.5 py-2.5 text-[15px] leading-5 text-white [word-break:break-word]">{stream.pending}</p> : null}
      {reveal.written.map((text, index) => <div key={`live-${index}`} data-thread-item={`live-${index}`}><CoachLine className="mr-10 w-fit max-w-[85%] text-[17px] leading-[23px]">{text}</CoachLine></div>)}
      {reveal.typing ? <div key={reveal.typing.id} data-thread-item={reveal.typing.id}><CoachLine className="mr-10 w-fit max-w-[85%] text-[17px] leading-[23px]">
        <span aria-hidden="true">{reveal.typing.text}</span><span className="sr-only">{reveal.typing.full}</span></CoachLine></div> : null}
      {canPlay && !reveal.revealing && last?.kind === 'coach' ? <LineActions failed={!!last.failed} more={!!last.more} busy={busy} onRetry={() => void act({ action: 'retry' })} onSkip={() => void act({ action: 'skip' })}
        onMore={() => void act({ action: 'say', text: tr('coach.activity.tell_me_more', 'Tell me more') })} onBack={() => void act({ action: 'back' })} /> : null}
      {reveal.working ? <CoachWorking label={tr('coach.activity.coach_is_thinking', 'Coach is thinking…')} /> : null}
      <div ref={end} />
      <div ref={room} aria-hidden="true" />
    </div>
    {canPlay ? <div className="space-y-2 px-4 pb-4 md:px-6">
      {!reveal.revealing && beat?.kind === 'teach' && beat.quick_replies.length ? <div className="flex flex-wrap gap-2" role="group" aria-label={tr('coach.follow_ups', 'Things you could say next')}>
        {beat.quick_replies.map((reply) => <CoachFollowUpChip key={reply.label} label={reply.label} onClick={() => void act(reply.moves_on ? { action: 'next', text: reply.label } : { action: 'say', text: reply.label })} />)}
      </div> : null}
      {!reveal.revealing && beat?.kind === 'teach' && !beat.quick_replies.some((reply) => reply.moves_on) ? <div className="flex flex-wrap gap-2">
        <CoachFollowUpChip label={tr('coach.activity.keep_going', 'Keep going')} onClick={() => void act({ action: 'next' })} />
      </div> : null}
      <CoachReplyBar onSend={(text) => void act({ action: 'say', text })} placeholder={chatPlaceholder(beat)} disabled={busy} onTyping={setTyping} />
    </div> : null}
    {gallerySheet}
  </div>
}
