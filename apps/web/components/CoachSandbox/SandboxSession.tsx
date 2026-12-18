'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { sandboxApi, sandboxKeys, type SandboxReply } from '@services/coach/sandbox'
import { cn } from '@/lib/utils'
import { Loading, OpenRow, PanelHead, Problem, RowList, card, quiet, showLink } from './parts'
import { replyTime, showReply, useSandboxLog } from './SandboxUsage'

const money = (value: number) => (value < 0.01 && value > 0 ? '<$0.01' : `$${value.toFixed(2)}`)
const count = (value: number) => (value >= 10_000 ? `${(value / 1000).toFixed(1)}k` : value.toLocaleString())
const plural = (value: number, one: string, many = `${one}s`) => `${value} ${value === 1 ? one : many}`
const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length
type View = 'home' | 'log' | 'agents' | 'tools' | 'pages'
type Chat = { uuid: string; title: string; replies: SandboxReply[] }

/** Each Coach chat in the order it started; the newest first (DEV-381 Session log). */
export function chatsOf(replies: SandboxReply[]): Chat[] {
  const chats: Chat[] = []
  for (const reply of replies) {
    const chat = chats.find((item) => item.uuid === reply.conversation_uuid)
    if (chat) chat.replies.push(reply)
    else chats.push({ uuid: reply.conversation_uuid, title: reply.conversation_title, replies: [reply] })
  }
  return chats.reverse()
}

/** Session (CO-10 R10, DEV-381 Session): the numbers, then rows that open the log, agents, tool calls and pages. */
export default function SandboxSession({ learner }: { learner: string }) {
  const session = useSWR(sandboxKeys.session, sandboxApi.session, { refreshInterval: 5000 })
  const log = useSandboxLog()
  const [view, setView] = useState<View>('home')
  const data = session.data
  if (session.error) return <Problem>{(session.error as Error).message}</Problem>
  if (!data) return <Loading>Loading the session…</Loading>
  const replies = log.data?.replies || []
  const chats = chatsOf(replies)
  const home = () => setView('home')

  if (view === 'log') return <SessionLog chats={chats} learner={learner} onBack={home} />
  if (view === 'agents') return <div><PanelHead title="Agents" onBack={home} />
    {data.agents.length ? <List rows={data.agents.map((agent) => [`${agent.name}${agent.version ? ` · v${agent.version}` : ' · unsaved'}`, plural(agent.replies, 'reply', 'replies')])} /> : <p className={quiet}>No replies yet.</p>}</div>
  if (view === 'tools') return <div><PanelHead title="Tool calls" onBack={home} />
    {data.tools.length ? <List rows={data.tools.map((tool) => [tool.name, String(tool.count)])} /> : <p className={quiet}>Coach hasn’t called a tool yet.</p>}</div>
  if (view === 'pages') return <div><PanelHead title={`Pages ${learner} visited`} onBack={home} />
    {data.pages.length ? <List rows={data.pages.map((page) => [page.title || page.path, replyTime(page.at)])} /> : <p className={quiet}>None yet.</p>}</div>

  const activities = data.pages.filter((page) => page.path.includes('/activities/') || page.path.includes('/first-phase')).length
  return <div className="space-y-4">
    <dl className={cn(card, 'grid grid-cols-2 overflow-hidden')}>
      {[['Time', `${data.minutes} min`], ['Messages', count(data.messages)], ['Cost', money(data.cost)], ['Tokens', count(data.input_tokens + data.output_tokens)]].map(([label, value], index) =>
        <div key={label} className={cn('px-4 py-3', index % 2 === 0 && 'border-r border-border', index < 2 && 'border-b border-border')}>
          <dd className="text-xl font-extrabold tabular-nums tracking-[-0.02em] text-foreground">{value}</dd><dt className="text-[13px] text-muted-foreground">{label}</dt>
        </div>)}
    </dl>
    <RowList label="Session">
      <OpenRow title="Log" detail={`${plural(chats.length, 'Coach chat')} · ${plural(replies.length, 'reply', 'replies')}`} onClick={() => setView('log')} />
      <OpenRow title="Agents" detail={data.agents.length ? data.agents.map((agent) => `${agent.name} ${agent.replies}`).join(', ') : 'No replies yet'} onClick={() => setView('agents')} />
      <OpenRow title="Tool calls" detail={data.tools.length ? data.tools.map((tool) => `${tool.name} ${tool.count}`).join(', ') : 'None yet'} onClick={() => setView('tools')} />
      <OpenRow title={`Pages ${learner} visited`} detail={`${plural(data.pages.length, 'page')}${activities ? ` · ${plural(activities, 'Coach activity', 'Coach activities')}` : ''}`} onClick={() => setView('pages')} />
    </RowList>
    <p className={quiet}>Cost is an estimate from list prices.</p>
  </div>
}

function List({ rows }: { rows: string[][] }) {
  return <ul className={cn(card, 'divide-y divide-border overflow-hidden')}>
    {rows.map(([name, value], index) => <li key={`${name}:${index}`} className="flex items-center justify-between gap-3 px-4 py-3 text-[15px]">
      <span className="min-w-0 truncate text-foreground">{name}</span><span className="shrink-0 text-[13px] text-muted-foreground">{value}</span>
    </li>)}
  </ul>
}

/** R4/Panel · Session log (DEV-381): one group per Coach chat, newest open; the learner's message, then each reply and tool call. */
function SessionLog({ chats, learner, onBack }: { chats: Chat[]; learner: string; onBack: () => void }) {
  const [open, setOpen] = useState<string | null>(chats[0]?.uuid || null)
  return <div>
    <PanelHead title="Log" onBack={onBack} />
    {!chats.length ? <p className={quiet}>No replies yet. Chat with Coach as {learner}.</p> : <ul className="space-y-3">
      {chats.map((chat, index) => {
        const tokens = chat.replies.reduce((sum, reply) => sum + reply.input_tokens + reply.output_tokens, 0)
        const isOpen = open === chat.uuid
        return <li key={chat.uuid} className={cn(card, 'overflow-hidden')}>
          <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : chat.uuid)} className="flex w-full items-center gap-3 bg-muted px-4 py-3 text-left">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-bold text-foreground">Chat {chats.length - index} · {chat.title || 'Coach'}</span>
              <span className="block text-[13px] text-muted-foreground">{replyTime(chat.replies[chat.replies.length - 1].at)} · {plural(chat.replies.length, 'reply', 'replies')} · {count(tokens)} tokens</span>
            </span>
            {isOpen ? <ChevronDown aria-hidden className="h-4 w-4 text-muted-foreground" /> : <ChevronRight aria-hidden className="h-4 w-4 text-muted-foreground" />}
          </button>
          {isOpen ? <ol className="divide-y divide-border border-t border-border">
            {chat.replies.flatMap((reply) => [
              reply.asked ? <Entry key={`${reply.message_uuid}:asked`} at={reply.at} title={learner} detail={`“${reply.asked}”`} /> : null,
              ...reply.tools.map((tool, toolIndex) => <Entry key={`${reply.message_uuid}:tool:${toolIndex}`} at={reply.at} title={`Tool · ${tool.name}`} detail={tool.result === undefined ? 'Called' : typeof tool.result === 'string' ? tool.result : JSON.stringify(tool.result).slice(0, 80)} />),
              <Entry key={reply.message_uuid} at={reply.at} title={`Reply ${reply.number}${reply.agent ? ` · ${reply.agent.name}` : ''}`}
                detail={[reply.face.emote || 'idle', ...reply.playbooks.map((book) => book.title), `${words(reply.text)} words`, reply.ms ? `${(reply.ms / 1000).toFixed(1)} s` : ''].filter(Boolean).join(' · ')}
                action={<button type="button" className={showLink} onClick={() => showReply(reply.message_uuid)}>Show</button>} />,
            ])}
          </ol> : null}
        </li>
      })}
    </ul>}
    <p className={cn(quiet, 'mt-3')}>Each new Coach chat starts a new group. Reset session clears the log.</p>
  </div>
}

function Entry({ at, title, detail, action }: { at: string; title: string; detail: string; action?: React.ReactNode }) {
  return <li className="flex items-start gap-3 px-4 py-2.5">
    <span className="w-16 shrink-0 text-[13px] text-muted-foreground">{replyTime(at)}</span>
    <span className="min-w-0 flex-1"><span className="block text-[13px] font-semibold text-foreground">{title}</span><span className="line-clamp-2 text-[13px] leading-[18px] text-muted-foreground">{detail}</span></span>
    {action}
  </li>
}
