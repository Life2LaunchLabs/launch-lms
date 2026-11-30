'use client'

import React from 'react'
import useSWR from 'swr'
import toast from 'react-hot-toast'
import { ArrowLeft, ChevronDown, ChevronRight, MessageSquareText, Plus, Send, Users, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'
import { Button } from '@components/ui/button'
import { Checkbox } from '@components/ui/checkbox'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@components/ui/dropdown-menu'
import { Input } from '@components/ui/input'
import { Label } from '@components/ui/label'
import { Skeleton } from '@components/ui/skeleton'
import EditSheet from '@components/Goals/edit/EditSheet'
import { PersonAvatar } from '@components/Goals/share/PersonAvatar'
import { MessageList, Notice, headers } from '@components/Connect/inbox/InboxThread'
import { connectApi, type ChatMessage } from '@services/connect/connect'
import { teamApi, teamKeys, type TeamMessage, type TeamThread as TeamThreadData, type TeamTopic, type TeamTopicRow } from '@services/connect/team'
import { useMentionable, useMentionInput } from '@components/Connect/workspace/mentions'

const REFRESH_MS = 5_000

function joined(names: string[]) {
  if (names.length <= 2) return names.join(tr('connect.home.and', ' and '))
  return `${names.slice(0, -1).join(', ')}${tr('connect.home.and', ' and ')}${names[names.length - 1]}`
}

/**
 * A learner's team thread (TH-3, CN-52): what's said to everyone, and topics the learner starts with the members
 * they pick. Talk with one member is a topic with just them. Staff never read it (CN-33).
 */
export default function TeamThread({ conversationUuid, token, onBack, backLabel }: {
  conversationUuid: string; token?: string; onBack?: () => void; backLabel?: string
}) {
  const [open, setOpen] = React.useState<string | null>(null)
  const [starting, setStarting] = React.useState(false)
  const { data: thread, error, mutate } = useSWR<TeamThreadData>(token ? teamKeys.thread(conversationUuid) : null, () => teamApi.thread(conversationUuid, token), { refreshInterval: REFRESH_MS })
  const { data: topic, mutate: mutateTopic } = useSWR<TeamTopic>(token && open ? teamKeys.topic(conversationUuid, open) : null, () => teamApi.topic(conversationUuid, open!, token), { refreshInterval: REFRESH_MS })
  const [draft, setDraft] = React.useState('')
  const [sending, setSending] = React.useState(false)
  const box = React.useRef<HTMLTextAreaElement>(null)
  // @ offers the people who read where you're writing: everyone on the team, or the topic's people (CN-120).
  const mentionable = useMentionable(conversationUuid, token, null, open)
  const mention = useMentionInput({ people: mentionable, value: draft, setValue: setDraft, input: box })

  // A link can open a topic: /connect/{thread}?topic={topic}.
  React.useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('topic')
    if (wanted) setOpen(wanted)
  }, [])
  React.useEffect(() => {
    if (!token) return
    connectApi.read(conversationUuid, token).catch(() => undefined)
  }, [conversationUuid, token, topic?.messages.length, thread?.messages.length])

  const send = async () => {
    const body = mention.toBody(draft)
    if (!body || sending) return
    setSending(true)
    try {
      await teamApi.post(conversationUuid, body, open, token)
      setDraft('')
      mention.reset()
      await (open ? mutateTopic() : mutate())
    } catch {
      toast.error(tr('connect.inbox.not_sent', 'That didn’t send. Try again.'))
    } finally {
      setSending(false)
    }
  }

  const others = (thread?.members || []).map((person) => person.name)
  const subtitle = thread ? thread.is_learner ? tr('connect.team.you_and', 'You, {{names}} · you manage', { names: joined(others) || tr('connect.team.no_one_yet', 'no one yet') })
    : joined([thread.learner?.name || '', ...others.filter((name) => name)].filter(Boolean)) : ''
  const single = topic && !topic.everyone && topic.people.length === 1 ? (thread?.is_learner ? topic.people[0]?.name : thread?.learner?.name) : null
  const placeholder = open ? single ? tr('connect.team.message_person', 'Message {{name}}', { name: single }) : tr('connect.team.message_topic', 'Message this topic')
    : thread?.is_learner ? tr('connect.team.message_everyone', 'Message everyone on your team') : tr('connect.team.message_team', 'Message the team')
  const canWrite = open ? Boolean(topic?.can_post) : Boolean(thread?.can_post)
  const byline = (message: ChatMessage) => (message as TeamMessage).former ? tr('connect.team.no_longer', 'no longer on the team') : null

  return <div className="flex min-h-0 flex-1 flex-col" data-team-thread>
    <header className="shrink-0 border-b border-border px-2 pb-3 pt-2 md:px-6">
      <div className="flex h-12 items-center gap-2 md:gap-3">
        {onBack ? <button type="button" onClick={onBack} aria-label={backLabel || tr('connect.chat_pane.back_to_connect', 'Back to Connect')} className="grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-foreground/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]"><ArrowLeft size={20} /></button> : null}
        <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300"><Users size={20} /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-black leading-tight">{thread ? thread.title : <Skeleton className="h-4 w-32" />}</span>
          <span className="block truncate text-xs text-muted-foreground">{subtitle}</span>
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
                {thread?.topics.length ? <span className="grid h-5 min-w-5 place-items-center rounded-full bg-blue-600 px-1.5 text-[11px] font-bold text-white dark:bg-blue-500">{thread.topics.length}</span> : null}
                <ChevronDown size={15} aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-72">
              {thread?.topics.map((row) => <DropdownMenuItem key={row.topic_uuid} onSelect={() => setOpen(row.topic_uuid)} className="flex items-center justify-between gap-2">
                <span className="truncate">{row.title}</span>{row.unread ? <span className="shrink-0 text-xs font-bold text-blue-600 dark:text-blue-400">{tr('connect.inbox.new_count', '{{count}} new', { count: row.unread })}</span> : null}
              </DropdownMenuItem>)}
              {!thread?.topics.length ? <p className="px-2 py-1.5 text-sm text-muted-foreground">{tr('connect.inbox.no_topics_yet', 'No topics yet')}</p> : null}
            </DropdownMenuContent>
          </DropdownMenu>
          {thread?.is_learner && thread.members.length ? <button type="button" onClick={() => setStarting(true)} className="inline-flex h-9 items-center gap-2 rounded-full border border-border bg-background px-3.5 text-sm font-semibold text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]">
            <Plus size={15} aria-hidden="true" />{tr('connect.team.new_topic', 'New topic')}
          </button> : null}
        </>}
      </div>
    </header>

    <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4 md:px-6">
      {error && !thread ? <p className="mx-auto max-w-sm rounded-2xl border border-border p-6 text-center text-sm text-muted-foreground">{tr('connect.team.didnt_load', 'This thread didn’t load.')} <button type="button" className="font-semibold underline" onClick={() => mutate()}>{tr('connect.connect_view.try_again', 'Try again')}</button></p>
        : !thread ? <div className="mx-auto flex max-w-[760px] flex-col gap-3"><Skeleton className="h-10 rounded-xl" /><Skeleton className="h-40 rounded-2xl" /></div>
        : open ? topic ? <div className="mx-auto flex max-w-[760px] flex-col gap-2"><Notice>{topic.notice}</Notice><MessageList messages={topic.messages} label={topic.title} byline={byline} /></div>
          : <div className="mx-auto flex max-w-[760px] flex-col gap-3"><Skeleton className="h-10 rounded-xl" /><Skeleton className="h-24 rounded-2xl" /></div>
        : <Stream thread={thread} onOpen={setOpen} byline={byline} />}
    </div>

    {canWrite ? <div className="shrink-0 px-3 pb-3 pt-2 md:px-6">
      <form className="relative mx-auto flex max-w-[760px] items-end gap-2 rounded-[28px] border border-border bg-background py-1.5 pl-4 pr-1.5 focus-within:ring-2 focus-within:ring-[var(--org-primary-color)]" onSubmit={(event) => { event.preventDefault(); send() }}>
        {mention.menu}
        <textarea ref={box} value={draft} onChange={(event) => setDraft(event.target.value)} rows={1} aria-label={tr('connect.inbox.message', 'Message')} placeholder={placeholder} {...mention.inputProps}
          onKeyDown={(event) => { if (mention.onKeyDown(event)) return; if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); send() } }}
          className="max-h-40 min-h-[40px] flex-1 resize-none bg-transparent py-2 text-[15px] outline-none placeholder:text-muted-foreground" />
        <button type="submit" disabled={!draft.trim() || sending} aria-label={tr('connect.team.send', 'Send')}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-blue-600 text-white disabled:opacity-40 dark:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)] focus-visible:ring-offset-2"><Send size={17} /></button>
      </form>
    </div> : null}

    {thread?.is_learner ? <NewTopicSheet open={starting} onOpenChange={setStarting} thread={thread} token={token}
      onStarted={(started) => { setStarting(false); setOpen(started.topic_uuid); void mutate() }} /> : null}
  </div>
}

type Item = { kind: 'topic'; time: string; row: TeamTopicRow } | { kind: 'messages'; time: string; messages: TeamMessage[] }

/** What's said to everyone and the topic cards, in the order they happened. */
function Stream({ thread, onOpen, byline }: {
  thread: TeamThreadData
  onOpen: (topicUuid: string) => void // eslint-disable-line no-unused-vars
  byline: (message: ChatMessage) => string | null // eslint-disable-line no-unused-vars
}) {
  const items: Item[] = [
    ...thread.topics.map((row) => ({ kind: 'topic' as const, time: row.time, row })),
    ...thread.messages.map((message) => ({ kind: 'messages' as const, time: message.creation_date, messages: [message] })),
  ].sort((a, b) => a.time.localeCompare(b.time))
  // Messages in a row stay together, so a sender's name shows once.
  const grouped = items.reduce<Item[]>((out, item) => {
    const last = out[out.length - 1]
    if (item.kind === 'messages' && last?.kind === 'messages') return [...out.slice(0, -1), { ...last, messages: [...last.messages, ...item.messages] }]
    return [...out, item]
  }, [])
  const days = headers(grouped.map((item) => item.time))
  return <div className="mx-auto flex max-w-[760px] flex-col gap-3">
    <Notice>{thread.notice}</Notice>
    {!grouped.length ? <div className="rounded-2xl border border-dashed border-border px-4 py-8 text-center">
      <p className="font-bold">{thread.members.length ? tr('connect.team.empty', 'Nothing here yet') : tr('connect.team.empty_alone', 'No one on your team yet')}</p>
      <p className="mt-1 text-sm leading-6 text-muted-foreground">{thread.is_learner ? tr('connect.team.empty_line', 'Write to everyone below, or start a topic with just the people you pick.') : tr('connect.team.empty_member_line', 'Write to the team below.')}</p>
    </div> : null}
    {grouped.map((item, index) => <React.Fragment key={item.kind === 'topic' ? item.row.topic_uuid : item.messages[0].message_uuid}>
      {days[index] && item.kind === 'topic' ? <p className="text-center text-xs font-medium text-muted-foreground">{days[index]}</p> : null}
      {item.kind === 'topic' ? <TopicCard row={item.row} onOpen={() => onOpen(item.row.topic_uuid)} />
        : <MessageList messages={item.messages} label={tr('connect.team.to_everyone', 'Messages to everyone')} byline={byline} />}
    </React.Fragment>)}
  </div>
}

function TopicCard({ row, onOpen }: { row: TeamTopicRow; onOpen: () => void }) {
  const line = [tr('connect.inbox.topic', 'Topic'), row.who, row.count === 1 ? tr('connect.inbox.one_message', '1 message') : tr('connect.inbox.messages', '{{count}} messages', { count: row.count })].join(' · ')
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

/** New topic (CN-52): a name, and who's in it. Only the people picked read it. */
function NewTopicSheet({ open, onOpenChange, thread, token, onStarted }: {
  open: boolean
  onOpenChange: (open: boolean) => void // eslint-disable-line no-unused-vars
  thread: TeamThreadData; token?: string
  onStarted: (topic: TeamTopic) => void // eslint-disable-line no-unused-vars
}) {
  const [title, setTitle] = React.useState('')
  const [picked, setPicked] = React.useState<string[]>([])
  const [saving, setSaving] = React.useState(false)
  React.useEffect(() => { if (open) { setTitle(''); setPicked([]) } }, [open])
  const names = thread.members.filter((person) => picked.includes(String(person.user_uuid))).map((person) => person.name)
  const ready = title.trim() && picked.length
  const start = async () => {
    if (!ready || saving) return
    setSaving(true)
    try {
      onStarted(await teamApi.startTopic(thread.conversation_uuid, title.trim(), picked, token))
    } catch (startError: any) {
      toast.error(startError?.message || tr('connect.team.not_started', 'That topic didn’t start. Try again.'))
    } finally {
      setSaving(false)
    }
  }
  return <EditSheet open={open} onOpenChange={onOpenChange} color="" title={tr('connect.team.new_topic', 'New topic')}
    footer={<Button type="button" className="h-12 w-full rounded-full text-[15px] font-bold" disabled={!ready || saving} onClick={start}>
      {names.length ? tr('connect.team.start_with', 'Start topic with {{names}}', { names: joined(names) }) : tr('connect.team.start', 'Start topic')}
    </Button>}>
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="team-topic-name">{tr('connect.team.topic_name', 'Topic name')}</Label>
      <Input id="team-topic-name" value={title} maxLength={80} onChange={(event) => setTitle(event.target.value)} placeholder={tr('connect.team.topic_placeholder', 'College visits')} />
    </div>
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">{tr('connect.team.whos_in_it', 'Who’s in it')}</legend>
      <ul className="divide-y divide-border rounded-2xl border border-border">
        {thread.members.map((person) => {
          const id = `team-topic-${person.user_uuid}`
          return <li key={person.user_uuid}>
            <label htmlFor={id} className="flex cursor-pointer items-center gap-3 px-3 py-3">
              <PersonAvatar user={person as any} size="sm" />
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{person.name}</span>{person.label ? <span className="block truncate text-xs text-muted-foreground">{person.label}</span> : null}</span>
              <Checkbox id={id} checked={picked.includes(String(person.user_uuid))} onCheckedChange={(on) => setPicked((now) => on ? [...now, String(person.user_uuid)] : now.filter((item) => item !== person.user_uuid))} />
            </label>
          </li>
        })}
      </ul>
      <p className={cn('text-xs text-muted-foreground')}>{tr('connect.team.only_picked', 'Only the people you pick see this topic.')}</p>
    </fieldset>
  </EditSheet>
}
