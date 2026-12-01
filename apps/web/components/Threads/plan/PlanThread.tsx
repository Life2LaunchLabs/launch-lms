'use client'

import React from 'react'
import useSWR from 'swr'
import toast from 'react-hot-toast'
import { ArrowLeft, ClipboardList, Copy, CornerUpLeft, Flag, Info, MoreVertical, Search, Send, Share2, Users, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { useLHSession } from '@components/Contexts/LHSessionContext'
import { useHub } from '@components/Hub/HubContext'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@components/ui/dropdown-menu'
import { Button } from '@components/ui/button'
import EditSheet from '@components/Goals/edit/EditSheet'
import { PersonAvatar } from '@components/Goals/share/PersonAvatar'
import { CardMessage } from '@components/Connect/workspace/ChatCards'
import { MessageText } from '@components/Connect/workspace/tags'
import { useMentionable, useMentionInput } from '@components/Connect/workspace/mentions'
import { ProgressLine, StatusDot, StepActivity, SystemLine, stepDotState } from '@components/Threads/library/StepItem'
import { connectApi, type ChatMessage, type ChatTopic, type PlanRoom } from '@services/connect/connect'
import { planThreadApi, planThreadKeys, type MainRequest, type PlanRoomFeed, type PlanThread as PlanThreadData } from '@services/connect/planThread'
import PlanThreadInfo from './PlanThreadInfo'
import { RoomNotice, RoomPicker, StepChip, StepPickerSheet, names } from './planThreadParts'
import { buildPlanFeed, statusLabel, stepLine, type FeedEntry } from './planFeed'

const REFRESH_MS = 5_000
const REACTIONS = ['👍', '❤️', '🎉', '😂', '🙏']

function dayLabel(iso: string) {
  const day = new Date(iso)
  const today = new Date()
  const start = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  const diff = Math.round((start(today) - start(day)) / 86_400_000)
  if (diff === 0) return tr('threads.plan.today', 'Today')
  if (diff === 1) return tr('threads.plan.yesterday', 'Yesterday')
  if (diff < 7) return day.toLocaleDateString(undefined, { weekday: 'long' })
  return day.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })

/** Something staff can do on one step from its view, such as reviewing what was turned in. */
export type StepAction = { label: string; href?: string; onClick?: () => void }

/**
 * A plan thread (TH-7): which thread you're in and a way back, its rooms (Main thread, My team, Staff
 * notes) and steps as subthreads, a step's messages grouped into one item, who will read before you
 * send, each message's own actions, and thread info. Opened full screen in Connect or beside the plan.
 */
export default function PlanThread({ goalUuid, token, orgslug, planHref, onBack, backLabel, onClose, initialStep = null, initialRoom, focusMessage = null, stepAction, above, headerActions }: {
  goalUuid: string
  token?: string
  orgslug: string
  /** Where the plan page is, for thread info's Open plan. */
  planHref?: string
  onBack?: () => void
  backLabel?: string
  /** Docked beside a page: a close button instead of a way back. */
  onClose?: () => void
  initialStep?: string | null
  initialRoom?: PlanRoom
  /** A message to open at, such as the one someone was mentioned in (CN-123). */
  focusMessage?: string | null
  /** Staff viewing a learner's plan thread: the step's own action, e.g. Review when it was turned in. */
  stepAction?: (step: { step_uuid: string; status: string; title: string }) => StepAction | null // eslint-disable-line no-unused-vars
  /** Shown above the header, such as a way back to the group the thread was opened from. */
  above?: React.ReactNode
  /** Buttons at the right of the header from where it's shown, such as full screen and close in the side panel. */
  headerActions?: React.ReactNode
}) {
  const session = useLHSession() as any
  const viewerId: number | undefined = session?.data?.user?.id
  const hub = useHub()
  const { data: thread, error, mutate: mutateThread } = useSWR<PlanThreadData>(token ? planThreadKeys.thread(goalUuid) : null, () => planThreadApi.thread(goalUuid, token), { refreshInterval: REFRESH_MS * 3 })
  const [room, setRoom] = React.useState<PlanRoom | null>(initialRoom || null)
  const [step, setStep] = React.useState<string | null>(initialStep)
  const [picking, setPicking] = React.useState(false)
  const [info, setInfo] = React.useState(false)
  const [searching, setSearching] = React.useState(false)
  const [query, setQuery] = React.useState('')
  const rooms = thread?.rooms || []
  const opening = thread?.default_room && rooms.some((item) => item.key === thread.default_room) ? thread.default_room : rooms[0]?.key || null
  const current: PlanRoom | null = room && rooms.some((item) => item.key === room) ? room : opening
  const { data: feed, mutate: mutateFeed } = useSWR<PlanRoomFeed>(token && current && thread?.conversation_uuid ? planThreadKeys.room(goalUuid, current, step) : null,
    () => planThreadApi.room(goalUuid, current!, step, token), { refreshInterval: REFRESH_MS, keepPreviousData: true })
  const refresh = React.useCallback(() => { void mutateFeed(); void mutateThread() }, [mutateFeed, mutateThread])

  // Opening a room marks the thread read.
  const conversation = thread?.conversation_uuid
  const lastSeen = feed?.messages[feed.messages.length - 1]?.message_uuid
  React.useEffect(() => { if (conversation && lastSeen && token) void connectApi.read(conversation, token).catch(() => undefined) }, [conversation, lastSeen, token])

  if (error) return <div className="grid h-full place-items-center p-6 text-center text-sm text-muted-foreground">{tr('threads.plan.not_found', 'This thread isn’t available to you.')}</div>
  if (!thread) return <div className="flex h-full flex-col gap-3 p-4" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-2xl bg-muted" />)}</div>

  const roomRow = rooms.find((item) => item.key === current)
  const steps = thread.steps
  const chosen = step ? steps.find((item) => item.step_uuid === step) : undefined
  const unread: Partial<Record<PlanRoom, number>> = {}
  for (const item of steps) for (const [key, value] of Object.entries(item.rooms)) unread[key as PlanRoom] = (unread[key as PlanRoom] || 0) + (value?.unread || 0)
  const others = (roomRow?.people || []).filter((person) => person.id !== viewerId).map((person) => person.name)
  const topic: ChatTopic = { goal_uuid: thread.goal_uuid, title: thread.title, status: thread.status, source: '', count: 0, progress: thread.progress, steps: thread.steps }
  const subtitle = [thread.mine ? thread.org?.name : thread.learner?.name, tr('threads.plan.tap_for_info', 'tap for info')].filter(Boolean).join(' · ')
  const progress = thread.progress
  const action = chosen && stepAction ? stepAction(chosen) : null

  return <section className="flex h-full min-h-0 flex-col bg-background" aria-label={tr('threads.plan.thread_about', 'Thread about {{title}}', { title: thread.title })}>
    {above}
    <header className="shrink-0 border-b border-border">
      <div className="flex h-14 items-center gap-1 px-2 sm:px-3">
        {onBack ? <Button type="button" size="icon" variant="ghost" className="h-10 w-10 shrink-0" onClick={onBack} aria-label={backLabel || tr('threads.plan.back', 'Back')}><ArrowLeft className="h-5 w-5" /></Button> : null}
        <button type="button" onClick={() => setInfo(true)} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-1.5 py-1 text-left hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]"
          aria-label={tr('threads.plan.open_info', '{{title}}, open thread info', { title: thread.title })}>
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"><ClipboardList size={18} aria-hidden="true" /></span>
          <span className="min-w-0">
            <span className="block truncate text-[15px] font-bold leading-tight">{thread.title}</span>
            <span className="block truncate text-xs text-muted-foreground">{subtitle}</span>
          </span>
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" size="icon" variant="ghost" className="h-10 w-10 shrink-0" aria-label={tr('threads.plan.thread_menu', 'Thread menu')}><MoreVertical className="h-5 w-5" /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem onSelect={() => setSearching(true)}><Search /> {tr('threads.plan.search_in_thread', 'Search in thread')}</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setInfo(true)}><Info /> {tr('threads.plan.thread_info', 'Thread info')}</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setInfo(true)}><Users /> {tr('threads.plan.people_and_access', 'People and access')}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {headerActions ? <span className="flex shrink-0 items-center gap-1">{headerActions}</span> : null}
        {onClose ? <Button type="button" size="icon" variant="ghost" className="h-10 w-10 shrink-0" onClick={onClose} aria-label={tr('threads.plan.close', 'Close thread')}><X className="h-5 w-5" /></Button> : null}
      </div>
      <div className="flex items-center gap-2 overflow-x-auto px-3 pb-2.5 [scrollbar-width:none] sm:px-4">
        {current ? <RoomPicker rooms={rooms} room={current} onRoom={setRoom} unread={unread} viewerId={viewerId} orgName={thread.org?.name}
          onCoach={hub ? () => { onClose?.(); hub.open({ room: `plan:${thread.goal_uuid}` }) } : undefined} /> : null}
        {steps.length && current ? <StepChip steps={steps} step={step} room={current} onPick={() => setPicking(true)} onClear={() => setStep(null)} /> : null}
      </div>
      {/* CN-44: progress shows here only, never on each update. Narrowed to a step, the step's own status. */}
      {chosen ? <div className="flex items-center gap-2 px-4 pb-2.5 text-xs" data-step-status="">
        <StatusDot state={stepDotState(chosen.status)} size={16} />
        <span className="min-w-0 flex-1 truncate font-medium">{statusLabel(chosen.status)}</span>
        {action ? action.href ? <a href={action.href} className="shrink-0 rounded font-semibold text-[var(--org-primary-color,#2563eb)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]">{action.label}</a>
          : <button type="button" onClick={action.onClick} className="shrink-0 rounded font-semibold text-[var(--org-primary-color,#2563eb)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]">{action.label}</button> : null}
      </div> : progress?.total ? <ProgressLine label={tr('threads.plan.plan_progress', 'Plan progress')} detail={tr('threads.plan.n_of_steps', '{{done}} of {{total}} steps', { done: progress.done, total: progress.total })}
        done={progress.done} total={progress.total} toReview={progress.submitted} /> : null}
      {searching ? <div className="flex items-center gap-2 px-3 pb-2.5 sm:px-4">
        <label className="flex h-9 flex-1 items-center gap-2 rounded-xl bg-muted px-3 text-sm">
          <Search size={15} className="text-muted-foreground" aria-hidden="true" />
          <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder={tr('threads.plan.search_placeholder', 'Search this room')} aria-label={tr('threads.plan.search_in_thread', 'Search in thread')} className="min-w-0 flex-1 bg-transparent outline-none" />
        </label>
        <Button type="button" size="icon" variant="ghost" className="h-9 w-9" onClick={() => { setSearching(false); setQuery('') }} aria-label={tr('threads.plan.stop_searching', 'Stop searching')}><X className="h-4 w-4" /></Button>
      </div> : null}
    </header>

    {thread.main_request ? <HelperAnswer request={thread.main_request} thread={thread} token={token} onDone={refresh} /> : null}

    {current && conversation ? <RoomBody key={`${current}:${step || ''}`} thread={thread} feed={feed} room={current} focus={focusMessage} stepTitle={chosen?.title} step={step} others={others} topic={topic}
      orgslug={orgslug} token={token} query={query} onStep={setStep} onChanged={refresh} viewerId={viewerId} planHref={planHref} /> : <div className="grid flex-1 place-items-center p-6 text-center text-sm text-muted-foreground">
      {tr('threads.plan.waiting_room', 'You’ll read the Main thread once staff approve you.')}
    </div>}

    <StepPickerSheet open={picking} onOpenChange={setPicking} title={thread.title} steps={steps} step={step} room={current || 'all'} onStep={setStep} />
    <PlanThreadInfo open={info} onOpenChange={setInfo} thread={thread} token={token} planHref={planHref} viewerId={viewerId} onSearch={() => { setInfo(false); setSearching(true) }} onChanged={refresh} />
  </section>
}

/** A room's feed and composer. */
function RoomBody({ thread, feed, room, focus, step, stepTitle, others, topic, orgslug, token, query, onStep, onChanged, viewerId, planHref }: {
  thread: PlanThreadData
  feed: PlanRoomFeed | undefined
  room: PlanRoom
  focus?: string | null
  step: string | null
  stepTitle?: string
  others: string[]
  topic: ChatTopic
  orgslug: string
  token?: string
  query: string
  onStep: (step: string | null) => void // eslint-disable-line no-unused-vars
  onChanged: () => void
  viewerId?: number
  planHref?: string
}) {
  const [draft, setDraft] = React.useState('')
  const [sending, setSending] = React.useState(false)
  const [sharing, setSharing] = React.useState<{ message: ChatMessage; readers: string[] } | null>(null)
  const [reporting, setReporting] = React.useState<ChatMessage | null>(null)
  const input = React.useRef<HTMLTextAreaElement>(null)
  const bottom = React.useRef<HTMLDivElement>(null)
  const conversation = thread.conversation_uuid!
  // @ offers the people who read this room, and only them (CN-120, CN-121).
  const mentionable = useMentionable(conversation, token, room)
  const mention = useMentionInput({ people: mentionable, value: draft, setValue: setDraft, input })

  // CN-35: each step once, at its newest activity; steps one update touched are one item with a line each.
  const entries: FeedEntry[] = React.useMemo(() => buildPlanFeed(feed?.messages || [], feed?.step_items || [], onStep), [feed, onStep])
  const needle = query.trim().toLowerCase()
  const searchText = (entry: FeedEntry) => entry.kind === 'activity' ? [entry.event, ...entry.lines.flatMap((line) => [line.title, line.latest || ''])].join(' ') : entry.message.preview || ''
  const shown = needle ? entries.filter((entry) => searchText(entry).toLowerCase().includes(needle)) : entries
  const handIn = planHref && step ? `${planHref}${planHref.includes('?') ? '&' : '?'}step=${encodeURIComponent(step)}` : undefined
  const newest = entries[entries.length - 1]?.key
  const landed = React.useRef(!focus)
  React.useEffect(() => {
    // Opened at a message (a mention, CN-123): show it once it's here, then follow new messages as usual.
    if (!landed.current && feed) {
      landed.current = true
      const row = focus && feed.messages.some((message) => message.message_uuid === focus) ? document.querySelector(`[data-message="${CSS.escape(focus)}"]`) : null
      if (row) { row.scrollIntoView({ block: 'center' }); return }
    }
    bottom.current?.scrollIntoView({ block: 'end' })
  }, [newest, feed, focus])

  const send = async () => {
    const body = mention.toBody(draft)
    if (!body || sending) return
    setSending(true)
    try {
      await connectApi.send(conversation, body, token, { room, scope: step ? { goal_uuid: thread.goal_uuid, step_uuid: step } : undefined })
      setDraft('')
      mention.reset()
      onChanged()
    } catch (err: any) {
      toast.error(err?.message || tr('threads.plan.not_sent', 'Your message wasn’t sent'))
    } finally {
      setSending(false)
    }
  }

  const askShare = async (message: ChatMessage) => {
    try {
      await planThreadApi.share(thread.goal_uuid, message.message_uuid, false, token)
    } catch (err: any) {
      if (err?.status === 409 && err?.detail?.code === 'confirm') {
        setSharing({ message, readers: (err.detail.readers || []).filter((person: any) => person.id !== viewerId).map((person: any) => person.name) })
      } else toast.error(err?.message || tr('threads.plan.not_shared', 'Couldn’t share it'))
    }
  }

  const placeholder = stepTitle ? (room === 'team' ? tr('threads.plan.reply_team_step', 'Reply to my team about {{step}}', { step: stepTitle }) : room === 'staff' ? tr('threads.plan.note_step', 'Staff note about {{step}}', { step: stepTitle }) : tr('threads.plan.reply_step', 'Reply about {{step}}', { step: stepTitle }))
    : room === 'team' ? tr('threads.plan.message_team', 'Message my team') : room === 'staff' ? tr('threads.plan.write_note', 'Write a staff note') : tr('threads.plan.message_main', 'Message the main thread')
  // An organization's admins read the Main thread and Staff notes of every plan of theirs, so they're named too (CN-34).
  const admins = thread.external && room !== 'team' && thread.org ? [tr('threads.plan.org_admins', '{{org}} admins', { org: thread.org.name })] : []
  const readers = [...others, ...admins].length ? tr('threads.plan.readers', 'Seen by {{names}}', { names: names([...others, ...admins], 4) }) : tr('threads.plan.readers_none', 'Only you can see this for now')

  let lastDay = ''
  return <>
    <div className="min-h-0 flex-1 overflow-y-auto" role="log" aria-live="polite" aria-label={tr('threads.plan.messages', 'Messages')}>
      <RoomNotice room={room} stepTitle={stepTitle} orgName={thread.org?.name} others={others} />
      {!feed ? <div className="flex flex-col gap-3 p-4">{[0, 1].map((i) => <div key={i} className="h-14 animate-pulse rounded-2xl bg-muted" />)}</div> : null}
      {feed && !shown.length ? <p className="px-6 py-10 text-center text-sm text-muted-foreground">{needle ? tr('threads.plan.no_match', 'Nothing here matches.') : stepTitle ? tr('threads.plan.empty_step', 'Nothing about {{step}} in this room yet.', { step: stepTitle }) : tr('threads.plan.empty_room', 'No messages here yet.')}</p> : null}
      <ol className="mx-auto flex max-w-3xl flex-col gap-1 px-3 py-3 sm:px-5">
        {shown.map((entry, index) => {
          const day = dayLabel(entry.at)
          const divider = day !== lastDay ? <li key={`day:${entry.key}`} className="py-2 text-center text-xs font-medium text-muted-foreground">{day}</li> : null
          lastDay = day
          if (entry.kind === 'activity') {
            return <React.Fragment key={entry.key}>{divider}<li className="my-2">
              <StepActivity event={entry.event} time={timeOf(entry.at)} lines={entry.lines} />
            </li></React.Fragment>
          }
          if (entry.kind === 'started') {
            const line = stepLine(entry.message)
            return <React.Fragment key={entry.key}>{divider}<li className="my-2"><SystemLine text={line?.text || entry.message.preview} time={timeOf(entry.at)} /></li></React.Fragment>
          }
          const message = entry.message
          const row = (item: ChatMessage, first: boolean, key?: string) => <MessageRow key={key} message={item} first={first} focused={!key && item.message_uuid === focus} topic={topic} orgslug={orgslug} token={token} thread={thread} room={room}
            canShare={Boolean(feed?.can_share)} onReply={() => { if (item.sender?.user_uuid) mention.add(item.sender); input.current?.focus() }}
            onShare={() => askShare(item)} onReport={() => setReporting(item)} onChanged={onChanged} conversation={conversation} />
          // In a step's view (CN-38, CN-43) an update is a dated line, and a note given with it is that person's message.
          const update = step ? stepLine(message) : null
          if (update) {
            const event = (message.card as any)?.events?.[0]?.event
            const viewable = handIn && event === 'turned_in'
            return <React.Fragment key={entry.key}>{divider}
              <li className="my-2"><SystemLine text={update.text} time={timeOf(entry.at)} action={viewable ? { label: tr('threads.plan.view_hand_in', 'View hand-in'), href: handIn } : null} /></li>
              {update.note ? row({ ...message, kind: 'text', card: null, body: update.note, preview: update.note, refs: [], reactions: [] } as ChatMessage, true, `${entry.key}:note`) : null}
            </React.Fragment>
          }
          const before = shown[index - 1]
          const previous = before && before.kind === 'message' ? before.message : undefined
          const first = !previous || previous.sender?.id !== message.sender?.id || previous.kind === 'card' || day !== dayLabel(previous.creation_date)
          return <React.Fragment key={entry.key}>{divider}{row(message, first)}</React.Fragment>
        })}
      </ol>
      <div ref={bottom} />
    </div>
    {feed?.can_post ? <form className="shrink-0 border-t border-border bg-background px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 sm:px-5" onSubmit={(event) => { event.preventDefault(); void send() }}>
      <p className="mx-auto mb-1.5 flex max-w-3xl items-center gap-1.5 text-xs text-muted-foreground"><Users size={12} aria-hidden="true" />{readers}</p>
      <div className="relative mx-auto flex max-w-3xl items-end gap-2 rounded-3xl border border-border bg-card py-1.5 pl-4 pr-1.5 focus-within:ring-2 focus-within:ring-[var(--org-primary-color)]">
        {mention.menu}
        <textarea ref={input} value={draft} onChange={(event) => setDraft(event.target.value)} rows={1} placeholder={placeholder} aria-label={placeholder} {...mention.inputProps}
          onKeyDown={(event) => { if (mention.onKeyDown(event)) return; if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send() } }}
          className="max-h-40 min-h-9 flex-1 resize-none bg-transparent py-2 text-sm outline-none placeholder:text-muted-foreground" />
        <Button type="submit" size="icon" disabled={!draft.trim() || sending} className="h-9 w-9 shrink-0 rounded-full" aria-label={tr('threads.plan.send_message', 'Send message')}><Send className="h-4 w-4" /></Button>
      </div>
    </form> : feed ? <p className="shrink-0 border-t border-border px-4 py-3 text-center text-xs text-muted-foreground">{tr('threads.plan.read_only', 'You can read this room but not write in it.')}</p> : null}

    <EditSheet open={Boolean(sharing)} onOpenChange={(open) => { if (!open) setSharing(null) }} color="" title={tr('threads.plan.share_title', 'Share to the main thread?')}
      description={sharing ? tr('threads.plan.share_who', '{{names}} will see a copy, marked as shared from My team. The original stays here.', { names: sharing.readers.length ? names(sharing.readers, 4) : tr('threads.plan.staff', 'Staff') }) : undefined}
      footer={<div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setSharing(null)}>{tr('threads.plan.cancel', 'Cancel')}</Button>
        <Button type="button" onClick={async () => {
          if (!sharing) return
          try { await planThreadApi.share(thread.goal_uuid, sharing.message.message_uuid, true, token); toast.success(tr('threads.plan.shared', 'Shared to the main thread')); onChanged() } catch (err: any) { toast.error(err?.message || tr('threads.plan.not_shared', 'Couldn’t share it')) }
          setSharing(null)
        }}>{tr('threads.plan.share', 'Share')}</Button></div>}>
      {sharing ? <blockquote className="rounded-xl bg-muted px-3 py-2 text-sm">{sharing.message.preview}</blockquote> : null}
    </EditSheet>
    <ReportSheet message={reporting} conversation={conversation} token={token} onClose={() => setReporting(null)} />
  </>
}

/** One message with its own actions (CN-39): react, reply, share to the Main thread from My team, copy, report. */
function MessageRow({ message, first, focused, topic, orgslug, token, thread, room, canShare, onReply, onShare, onReport, onChanged, conversation }: {
  message: ChatMessage; first: boolean; focused?: boolean; topic: ChatTopic; orgslug: string; token?: string; thread: PlanThreadData; room: PlanRoom; canShare: boolean
  onReply: () => void; onShare: () => void; onReport: () => void; onChanged: () => void; conversation: string
}) {
  const card = message.card as any
  if (message.kind === 'card' && card?.type === 'main_request') return <MainRequestCard message={message} thread={thread} token={token} onChanged={onChanged} />
  if (message.kind === 'card' && card?.type !== 'shared_from_team') return <CardMessage message={message} orgslug={orgslug} token={token} topics={[topic]} time={timeOf(message.creation_date)} first={first} onTag={() => undefined} onAnswered={onChanged} />
  const shared = card?.type === 'shared_from_team' ? card : null
  const toGroup = card?.type === 'group_post'
  const react = async (emoji: string) => { try { await connectApi.react(conversation, message.message_uuid, token, emoji); onChanged() } catch { toast.error(tr('threads.plan.not_reacted', 'Couldn’t add that')) } }
  const copy = async () => { try { await navigator.clipboard.writeText(message.preview); toast.success(tr('threads.plan.copied', 'Copied')) } catch { toast.error(tr('threads.plan.not_copied', 'Couldn’t copy')) } }
  const mine = message.mine
  return <li data-message={message.message_uuid} aria-current={focused ? 'true' : undefined} className={cn('group flex items-end gap-2', mine ? 'justify-end' : 'justify-start', first ? 'mt-2' : 'mt-0.5', focused && 'rounded-2xl py-1 ring-2 ring-[var(--org-primary-color)] ring-offset-2 ring-offset-background')}>
    {!mine ? <span className="w-7 shrink-0">{first ? <PersonAvatar user={message.sender as any} size="xs" /> : null}</span> : null}
    <div className={cn('flex max-w-[80%] flex-col', mine ? 'items-end' : 'items-start')}>
      {first && !mine ? <span className="mb-0.5 px-1 text-xs text-muted-foreground">{message.sender?.name}{(message as ChatMessage & { former?: boolean }).former ? ` · ${tr('connect.team.no_longer', 'no longer on the team')}` : ''}</span> : null}
      <div className={cn('flex items-center gap-1', mine ? 'flex-row-reverse' : 'flex-row')}>
        <div className={cn('rounded-2xl px-3.5 py-2 text-sm leading-relaxed', mine ? 'bg-blue-600 text-white dark:bg-blue-500 [&_[data-person-tag]]:bg-white/20 [&_[data-person-tag]]:text-white' : 'bg-muted text-foreground', room === 'staff' && !mine && 'bg-amber-50 dark:bg-amber-500/10')}>
          {shared ? <span className={cn('mb-1 flex items-center gap-1 text-[11px] font-semibold', mine ? 'text-white/80' : 'text-muted-foreground')}><Share2 size={11} aria-hidden="true" />{tr('threads.plan.shared_from', 'Shared from My team · {{name}}', { name: shared.sender?.name || '' })}</span> : null}
          {toGroup ? <span className={cn('mb-1 flex items-center gap-1 text-[11px] font-semibold', mine ? 'text-white/80' : 'text-muted-foreground')}><Users size={11} aria-hidden="true" />{tr('threads.plan.sent_to_group', 'Sent to the whole group')}</span> : null}
          <MessageText body={message.body} refs={message.refs} inPlan={thread.goal_uuid} />
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted-foreground opacity-100 hover:bg-muted focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)] sm:opacity-0 sm:group-hover:opacity-100 data-[state=open]:opacity-100"
              aria-label={tr('threads.plan.message_actions', 'Actions for this message')}><MoreVertical size={15} /></button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align={mine ? 'end' : 'start'} className="w-60">
            <div className="flex justify-between px-1.5 py-1" role="group" aria-label={tr('threads.plan.react', 'React')}>
              {REACTIONS.map((emoji) => <DropdownMenuItem key={emoji} onSelect={() => react(emoji)} className="h-9 w-9 justify-center p-0 text-lg" aria-label={tr('threads.plan.react_with', 'React with {{emoji}}', { emoji })}>{emoji}</DropdownMenuItem>)}
            </div>
            <DropdownMenuSeparator />
            {!mine ? <DropdownMenuItem onSelect={onReply}><CornerUpLeft /> {tr('threads.plan.reply', 'Reply')}</DropdownMenuItem> : null}
            {room === 'team' && canShare && !shared ? <DropdownMenuItem onSelect={onShare} className="items-start">
              <Share2 className="mt-0.5" /><span><span className="block">{tr('threads.plan.share_to_main', 'Share to main thread')}</span><span className="block text-xs text-muted-foreground">{tr('threads.plan.org_will_see', '{{org}} will see it', { org: thread.org?.name || tr('threads.plan.staff', 'Staff') })}</span></span>
            </DropdownMenuItem> : null}
            <DropdownMenuItem onSelect={copy}><Copy /> {tr('threads.plan.copy', 'Copy')}</DropdownMenuItem>
            {!mine ? <DropdownMenuItem onSelect={onReport} className="text-red-600 focus:text-red-600 dark:text-red-400"><Flag /> {tr('threads.plan.report', 'Report')}</DropdownMenuItem> : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {message.reactions?.length ? <div className="mt-1 flex flex-wrap gap-1">
        {message.reactions.map((item) => <button key={item.emoji} type="button" onClick={() => react(item.emoji)} aria-pressed={item.mine}
          className={cn('flex h-6 items-center gap-1 rounded-full border px-2 text-xs', item.mine ? 'border-blue-600 bg-blue-50 dark:border-blue-400 dark:bg-blue-500/15' : 'border-border bg-card')}>{item.emoji}<span>{item.count}</span></button>)}
      </div> : null}
    </div>
  </li>
}

function requestLine(request: { status: string }, helper: string, org: string, mine: boolean) {
  if (request.status === 'asked') return tr('threads.plan.request_asked', 'Waiting for {{helper}} to accept, then {{org}} approves. Only {{who}} and staff see this.', { helper, org, who: mine ? tr('threads.plan.you_lower', 'you') : tr('threads.plan.the_learner', 'the learner') })
  if (request.status === 'pending') return tr('threads.plan.request_pending', '{{helper}} accepted. Waiting for {{org}} to approve.', { helper, org })
  if (request.status === 'approved') return tr('threads.plan.request_approved', '{{helper}} is in the main thread now.', { helper })
  return tr('threads.plan.request_declined', 'Not added to the main thread.')
}

/** CN-42: a request to add a helper to the Main thread, as the learner and staff see it in the Main thread. Staff approve once the helper accepted. */
function MainRequestCard({ message, thread, token, onChanged }: { message: ChatMessage; thread: PlanThreadData; token?: string; onChanged: () => void }) {
  const card = message.card as any
  const helper = card.helper?.name || tr('threads.plan.someone', 'Someone')
  const org = thread.org?.name || tr('threads.plan.staff', 'Staff')
  const staff = !thread.mine && thread.rooms.some((item) => item.key === 'staff')
  const [busy, setBusy] = React.useState(false)
  const decide = async (approve: boolean) => {
    setBusy(true)
    try { await planThreadApi.decideMain(thread.goal_uuid, card.request_uuid, approve, token); onChanged() } catch (err: any) { toast.error(err?.message || tr('threads.plan.not_saved', 'That didn’t go through')) } finally { setBusy(false) }
  }
  const title = thread.mine ? tr('threads.plan.you_asked', 'You asked to add {{helper}} to the main thread', { helper }) : tr('threads.plan.learner_asked', '{{learner}} asked to add {{helper}} to the main thread', { learner: thread.learner?.name || '', helper })
  return <li className="my-2 rounded-2xl bg-muted px-4 py-3 text-center">
    <p className="text-sm font-semibold">{title}</p>
    <p className="mt-0.5 text-xs text-muted-foreground">{requestLine(card, helper, org, thread.mine)}</p>
    {staff && card.status === 'pending' ? <div className="mt-2.5 flex justify-center gap-2">
      <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => decide(false)}>{tr('threads.plan.turn_down', 'Turn down')}</Button>
      <Button type="button" size="sm" disabled={busy} onClick={() => decide(true)}>{tr('threads.plan.approve', 'Approve')}</Button>
    </div> : null}
  </li>
}

/** A team member the learner asked to add to the Main thread: they accept or decline here, before staff approve. */
function HelperAnswer({ request, thread, token, onDone }: { request: MainRequest; thread: PlanThreadData; token?: string; onDone: () => void }) {
  const [busy, setBusy] = React.useState(false)
  const answer = async (accept: boolean) => {
    setBusy(true)
    try { await planThreadApi.answerMain(thread.goal_uuid, request.request_uuid, accept, token); onDone() } catch (err: any) { toast.error(err?.message || tr('threads.plan.not_saved', 'That didn’t go through')) } finally { setBusy(false) }
  }
  const org = thread.org?.name || tr('threads.plan.staff', 'Staff')
  return <div className="mx-3 mt-3 rounded-2xl border border-border bg-card p-4 sm:mx-5">
    <p className="text-sm font-semibold">{tr('threads.plan.asked_you', '{{learner}} asked to add you to the main thread', { learner: request.asked_by?.name || thread.learner?.name || '' })}</p>
    <p className="mt-0.5 text-xs text-muted-foreground">{request.status === 'asked' ? tr('threads.plan.asked_you_line', 'You’d talk with {{org}} staff about this plan. Once you accept, {{org}} approves.', { org }) : tr('threads.plan.waiting_approval', 'You accepted. Waiting for {{org}} to approve.', { org })}</p>
    {request.status === 'asked' ? <div className="mt-3 flex gap-2">
      <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => answer(false)}>{tr('threads.plan.decline', 'Decline')}</Button>
      <Button type="button" size="sm" disabled={busy} onClick={() => answer(true)}>{tr('threads.plan.accept', 'Accept')}</Button>
    </div> : null}
  </div>
}

function ReportSheet({ message, conversation, token, onClose }: { message: ChatMessage | null; conversation: string; token?: string; onClose: () => void }) {
  const [reason, setReason] = React.useState('')
  React.useEffect(() => { if (!message) setReason('') }, [message])
  return <EditSheet open={Boolean(message)} onOpenChange={(open) => { if (!open) onClose() }} color="" title={tr('threads.plan.report_title', 'Report this message')}
    description={tr('threads.plan.report_line', 'Life2Launch reviews reports. The sender isn’t told who reported it.')}
    footer={<div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>{tr('threads.plan.cancel', 'Cancel')}</Button>
      <Button type="button" variant="destructive" disabled={!reason.trim()} onClick={async () => {
        if (!message) return
        try { await connectApi.report(conversation, { reason: reason.trim(), message_uuid: message.message_uuid }, token); toast.success(tr('threads.plan.reported', 'Reported. Thank you.')) } catch (err: any) { toast.error(err?.message || tr('threads.plan.not_reported', 'Couldn’t send the report')) }
        onClose()
      }}>{tr('threads.plan.send_report', 'Send report')}</Button></div>}>
    <textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={3} aria-label={tr('threads.plan.report_reason', 'What’s wrong with it')} placeholder={tr('threads.plan.report_reason', 'What’s wrong with it')}
      className="w-full rounded-xl border border-border bg-background p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]" />
  </EditSheet>
}
