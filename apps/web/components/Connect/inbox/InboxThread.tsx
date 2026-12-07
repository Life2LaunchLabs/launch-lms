'use client'

import React from 'react'
import useSWR from 'swr'
import toast from 'react-hot-toast'
import { ArrowLeft, ChevronDown, ChevronRight, Lock, MessageSquareText, Plus, Send, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@components/ui/dropdown-menu'
import { Skeleton } from '@components/ui/skeleton'
import { PersonAvatar } from '@components/Goals/share/PersonAvatar'
import { OrgMark } from '@components/Connect/ConnectOrgs'
import { MessageText, OWN_BUBBLE_TAGS } from '@components/Connect/workspace/tags'
import { chatTime } from '@components/Connect/chatTime'
import { connectApi, type ChatMessage } from '@services/connect/connect'
import { EARLIER, topicApi, topicKeys, type Inbox, type InboxTopic, type InboxTopicRow } from '@services/connect/topics'
import { useMentionable, useMentionInput } from '@components/Connect/workspace/mentions'

const REFRESH_MS = 5_000

function dayLabel(iso: string) {
  const start = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  const diff = Math.round((start(new Date()) - start(new Date(iso))) / 86_400_000)
  if (diff === 0) return tr('connect.inbox.today', 'Today')
  if (diff === 1) return tr('connect.inbox.yesterday', 'Yesterday')
  return new Date(iso).toLocaleDateString(undefined, diff < 7 ? { weekday: 'long' } : { month: 'short', day: 'numeric' })
}

/** Each item's day label, only where the day changes. */
export function headers(stamps: string[]): Array<string | null> {
  return stamps.map((stamp, index) => {
    const day = dayLabel(stamp)
    return index && dayLabel(stamps[index - 1]) === day ? null : day
  })
}

export function Notice({ children }: { children: React.ReactNode }) {
  return <p className="mx-auto flex w-full max-w-[760px] items-start gap-2 rounded-xl bg-muted/70 px-3 py-2 text-[13px] leading-5 text-muted-foreground"><Lock size={14} className="mt-[3px] shrink-0" aria-hidden="true" />{children}</p>
}

/**
 * An organization's inbox (TH-2, CN-60): the learner starts a topic for each subject, and anyone who answers the
 * inbox reads and answers it (CN-62). All topics shows each topic as a card; a topic opens as its messages.
 */
export default function InboxThread({ conversationUuid, token, onBack, backLabel }: {
  conversationUuid: string; token?: string; onBack?: () => void; backLabel?: string
}) {
  const [open, setOpen] = React.useState<string | null>(null)
  const { data: inbox, error, mutate } = useSWR<Inbox>(token ? topicKeys.inbox(conversationUuid) : null, () => topicApi.inbox(conversationUuid, token), { refreshInterval: REFRESH_MS })
  const { data: topic, mutate: mutateTopic } = useSWR<InboxTopic>(token && open ? topicKeys.topic(conversationUuid, open) : null, () => topicApi.topic(conversationUuid, open!, token), { refreshInterval: REFRESH_MS })
  const orgName = inbox?.org?.name || tr('connect.inbox.the_organization', 'the organization')
  const [draft, setDraft] = React.useState('')
  const [sending, setSending] = React.useState(false)
  const composer = React.useRef<HTMLTextAreaElement>(null)
  // @ offers the people who read the topic you're writing in (CN-120).
  const mentionable = useMentionable(conversationUuid, token, null, open && open !== EARLIER ? open : null)
  const mention = useMentionInput({ people: mentionable, value: draft, setValue: setDraft, input: composer })

  React.useEffect(() => {
    if (!token) return
    connectApi.read(conversationUuid, token).catch(() => undefined)
  }, [conversationUuid, token, topic?.messages.length])

  const send = async () => {
    const body = mention.toBody(draft)
    if (!body || sending) return
    setSending(true)
    try {
      if (open && open !== EARLIER) {
        await topicApi.reply(conversationUuid, open, body, token)
        await mutateTopic()
      } else {
        const started = await topicApi.start(conversationUuid, body, token)
        setOpen(started.topic_uuid)
      }
      setDraft('')
      mention.reset()
      await mutate()
    } catch {
      toast.error(tr('connect.inbox.not_sent', 'That didn’t send. Try again.'))
    } finally {
      setSending(false)
    }
  }

  const learner = inbox?.is_learner
  const canWrite = open ? open !== EARLIER && (topic?.can_post ?? true) : Boolean(learner)
  const title = learner ? tr('connect.inbox.support', '{{org}} support', { org: orgName }) : inbox?.learner?.name || orgName
  const placeholder = open ? tr('connect.inbox.reply_to', 'Reply to {{org}}', { org: learner ? orgName : inbox?.learner?.name || '' }) : tr('connect.inbox.ask', 'Ask {{org}} a question', { org: orgName })

  return <div className="flex min-h-0 flex-1 flex-col" data-inbox-thread>
    <header className="shrink-0 border-b border-border px-2 pb-3 pt-2 md:px-6">
      <div className="flex h-12 items-center gap-2 md:gap-3">
        {onBack ? <button type="button" onClick={onBack} aria-label={backLabel || tr('connect.chat_pane.back_to_connect', 'Back to Connect')} className="grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-foreground/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]"><ArrowLeft size={20} /></button> : null}
        <OrgMark org={inbox?.org as any} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-black leading-tight">{inbox ? title : <Skeleton className="h-4 w-40" />}</span>
          <span className="block truncate text-xs text-muted-foreground">{tr('connect.inbox.staff_answer_here', '{{org}} · staff answer here', { org: orgName })}</span>
        </span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2 pl-1 md:pl-0">
        {open ? <span className="inline-flex h-9 max-w-full items-center gap-2 rounded-full bg-foreground pl-3.5 pr-1 text-sm font-semibold text-background">
          <MessageSquareText size={15} aria-hidden="true" /><span className="truncate">{topic?.title || '…'}</span>
          <button type="button" onClick={() => setOpen(null)} aria-label={tr('connect.inbox.all_topics_back', 'Back to all topics')} className="grid h-7 w-7 place-items-center rounded-full hover:bg-background/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-background"><X size={15} /></button>
        </span> : <>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="inline-flex h-9 items-center gap-2 rounded-full border border-border bg-background px-3.5 text-sm font-semibold hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]">
                <MessageSquareText size={15} aria-hidden="true" />{tr('connect.inbox.all_topics', 'All topics')}
                {inbox?.topics.length ? <span className="grid h-5 min-w-5 place-items-center rounded-full bg-blue-600 px-1.5 text-[11px] font-bold text-white dark:bg-blue-500">{inbox.topics.length}</span> : null}
                <ChevronDown size={15} aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-72">
              {inbox?.topics.map((row) => <DropdownMenuItem key={row.topic_uuid} onSelect={() => setOpen(row.topic_uuid)} className="flex items-center justify-between gap-2">
                <span className="truncate">{row.title}</span>{row.unread ? <span className="shrink-0 text-xs font-bold text-blue-600 dark:text-blue-400">{tr('connect.inbox.new_count', '{{count}} new', { count: row.unread })}</span> : null}
              </DropdownMenuItem>)}
              {inbox?.earlier ? <><DropdownMenuSeparator /><DropdownMenuItem onSelect={() => setOpen(EARLIER)}>{tr('connect.inbox.earlier', 'Earlier messages')}</DropdownMenuItem></> : null}
              {!inbox?.topics.length && !inbox?.earlier ? <p className="px-2 py-1.5 text-sm text-muted-foreground">{tr('connect.inbox.no_topics_yet', 'No topics yet')}</p> : null}
            </DropdownMenuContent>
          </DropdownMenu>
          {learner ? <button type="button" onClick={() => composer.current?.focus()} className="inline-flex h-9 items-center gap-2 rounded-full border border-border bg-background px-3.5 text-sm font-semibold text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]">
            <Plus size={15} aria-hidden="true" />{tr('connect.inbox.new_question', 'New question')}
          </button> : null}
        </>}
      </div>
    </header>

    <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4 md:px-6">
      {error && !inbox ? <p className="mx-auto max-w-sm rounded-2xl border border-border p-6 text-center text-sm text-muted-foreground">{tr('connect.inbox.didnt_load', 'This inbox didn’t load.')} <button type="button" className="font-semibold underline" onClick={() => mutate()}>{tr('connect.connect_view.try_again', 'Try again')}</button></p>
        : !inbox ? <div className="mx-auto flex max-w-[760px] flex-col gap-3"><Skeleton className="h-10 rounded-xl" /><Skeleton className="h-40 rounded-2xl" /><Skeleton className="h-40 rounded-2xl" /></div>
        : open ? <TopicMessages topic={topic} />
        : <TopicList inbox={inbox} onOpen={setOpen} />}
    </div>

    {canWrite ? <div className="shrink-0 px-3 pb-3 pt-2 md:px-6">
      <form className="relative mx-auto flex max-w-[760px] items-end gap-2 rounded-[28px] border border-border bg-background py-1.5 pl-4 pr-1.5 focus-within:ring-2 focus-within:ring-[var(--org-primary-color)]" onSubmit={(event) => { event.preventDefault(); send() }}>
        {mention.menu}
        <textarea ref={composer} value={draft} onChange={(event) => setDraft(event.target.value)} rows={1} aria-label={tr('connect.inbox.message', 'Message')} placeholder={placeholder} {...mention.inputProps}
          onKeyDown={(event) => { if (mention.onKeyDown(event)) return; if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); send() } }}
          className="max-h-40 min-h-[40px] flex-1 resize-none bg-transparent py-2 text-[15px] outline-none placeholder:text-muted-foreground" />
        <button type="submit" disabled={!draft.trim() || sending} aria-label={open ? tr('connect.inbox.send_reply', 'Send reply') : tr('connect.inbox.send_question', 'Send question')}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-blue-600 text-white disabled:opacity-40 dark:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)] focus-visible:ring-offset-2"><Send size={17} /></button>
      </form>
      {!open && learner ? <p className="mx-auto mt-1.5 max-w-[760px] px-4 text-xs text-muted-foreground">{tr('connect.inbox.starts_topic', 'Each question starts its own topic.')}</p> : null}
    </div> : null}
  </div>
}

function TopicList({ inbox, onOpen }: { inbox: Inbox; onOpen: (topicUuid: string) => void }) { // eslint-disable-line no-unused-vars
  const rows = [...inbox.topics].reverse()
  const days = headers(rows.map((row) => row.time))
  return <div className="mx-auto flex max-w-[760px] flex-col gap-3">
    <Notice>{inbox.readers}</Notice>
    {!inbox.topics.length ? <div className="rounded-2xl border border-dashed border-border px-4 py-8 text-center">
      <p className="font-bold">{inbox.is_learner ? tr('connect.inbox.empty_title', 'Ask anything') : tr('connect.inbox.empty_staff', 'No topics yet')}</p>
      <p className="mt-1 text-sm leading-6 text-muted-foreground">{inbox.is_learner ? tr('connect.inbox.empty_line', 'A real person from {{org}} answers. Each question gets its own topic, so it’s easy to find later.', { org: inbox.org?.name || '' }) : tr('connect.inbox.empty_staff_line', 'When they ask a question, it shows up here.')}</p>
    </div> : null}
    <ul className="flex flex-col gap-3" aria-label={tr('connect.inbox.topics', 'Topics')}>
      {rows.map((row, index) => {
        const header = days[index]
        return <li key={row.topic_uuid} className="flex flex-col gap-3">
          {header ? <p className="text-center text-xs font-medium text-muted-foreground">{header}</p> : null}
          <TopicCard row={row} onOpen={() => onOpen(row.topic_uuid)} />
        </li>
      })}
    </ul>
    {inbox.earlier ? <button type="button" onClick={() => onOpen(EARLIER)} className="self-center rounded-full px-3 py-1.5 text-sm font-semibold text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]">{tr('connect.inbox.see_earlier', 'Earlier messages ({{count}})', { count: inbox.earlier })}</button> : null}
  </div>
}

function TopicCard({ row, onOpen }: { row: InboxTopicRow; onOpen: () => void }) {
  const line = [tr('connect.inbox.topic', 'Topic'), row.answered_by.length ? tr('connect.inbox.answered_by', 'answered by {{names}}', { names: row.answered_by.slice(0, 2).join(', ') }) : tr('connect.inbox.waiting', 'waiting for an answer'),
    row.count === 1 ? tr('connect.inbox.one_message', '1 message') : tr('connect.inbox.messages', '{{count}} messages', { count: row.count })].join(' · ')
  return <article className="rounded-2xl border border-border bg-card p-4">
    <div className="flex items-start justify-between gap-3">
      <h3 className="min-w-0 text-[17px] font-bold leading-snug">{row.title}</h3>
      {row.unread ? <span className="shrink-0 rounded-full bg-blue-600 px-2 py-0.5 text-xs font-bold text-white dark:bg-blue-500">{tr('connect.inbox.new_count', '{{count}} new', { count: row.unread })}</span> : null}
    </div>
    <p className="mt-1 text-[13px] text-muted-foreground">{line}</p>
    {row.latest ? <p className="mt-3 truncate rounded-xl bg-muted/70 px-3 py-2.5 text-sm"><span className="font-semibold">{row.latest.mine ? tr('connect.inbox.you', 'You') : row.latest.who}:</span> {row.latest.text}</p> : null}
    <button type="button" onClick={onOpen} className="mt-3 inline-flex items-center gap-1 rounded-md text-sm font-semibold text-blue-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)] dark:text-blue-400">
      {tr('connect.inbox.open_topic', 'Open topic')}<ChevronRight size={15} aria-hidden="true" /><span className="sr-only">{row.title}</span>
    </button>
  </article>
}

function TopicMessages({ topic }: { topic?: InboxTopic }) {
  if (!topic) return <div className="mx-auto flex max-w-[760px] flex-col gap-3"><Skeleton className="h-10 rounded-xl" /><Skeleton className="h-24 rounded-2xl" /></div>
  return <div className="mx-auto flex max-w-[760px] flex-col gap-2">
    <Notice>{topic.readers}</Notice>
    <MessageList messages={topic.messages} label={topic.title} />
  </div>
}

/** A topic's messages, oldest first, with a day label where the day changes. `byline` adds to a sender's name. */
export function MessageList({ messages, label, byline }: {
  messages: ChatMessage[]; label: string
  byline?: (message: ChatMessage) => string | null // eslint-disable-line no-unused-vars
}) {
  const days = headers(messages.map((message) => message.creation_date))
  return <ol className="flex flex-col" aria-label={label}>
    {messages.map((message, index) => {
      const header = days[index]
      const previous = messages[index - 1]
      const first = !previous || previous.sender?.id !== message.sender?.id || Boolean(header)
      const mine = message.mine
      const extra = byline?.(message)
      return <li key={message.message_uuid} className="flex flex-col">
        {header ? <p className="my-3 text-center text-xs font-medium text-muted-foreground">{header}</p> : null}
        <div className={cn('flex items-end gap-2', mine ? 'justify-end' : 'justify-start', first ? 'mt-2' : 'mt-0.5')}>
          {!mine ? <span className="w-7 shrink-0">{first ? <PersonAvatar user={message.sender as any} size="xs" /> : null}</span> : null}
          <div className={cn('flex max-w-[80%] flex-col', mine ? 'items-end' : 'items-start')}>
            {first && !mine ? <span className="mb-0.5 px-1 text-xs text-muted-foreground">{message.sender?.name}{extra ? ` · ${extra}` : ''}</span> : null}
            <div className={cn('rounded-2xl px-3.5 py-2 text-[15px] leading-relaxed', mine ? cn('bg-blue-600 text-white dark:bg-blue-500', OWN_BUBBLE_TAGS) : 'bg-muted text-foreground')} title={chatTime(message.creation_date)}>
              <MessageText body={message.body} refs={message.refs} />
            </div>
          </div>
        </div>
      </li>
    })}
  </ol>
}
