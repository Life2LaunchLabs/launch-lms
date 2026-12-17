'use client'

import useSWR from 'swr'
import { sandboxApi, sandboxKeys } from '@services/coach/sandbox'
import { card, cardTitle } from './SandboxScenario'
import { showReply, useSandboxLog } from './SandboxUsage'

const money = (value: number) => (value < 0.01 && value > 0 ? '<$0.01' : `$${value.toFixed(2)}`)
const count = (value: number) => value.toLocaleString()

/** Session (CO-10 R10): the numbers, then every reply, the agents used, tool calls and pages visited. */
export default function SandboxSession() {
  const session = useSWR(sandboxKeys.session, sandboxApi.session, { refreshInterval: 5000 })
  const log = useSandboxLog()
  const data = session.data
  if (session.error) return <p role="alert" className="text-sm text-red-600">{(session.error as Error).message}</p>
  if (!data) return <p role="status" className="text-sm text-muted-foreground">Loading the session…</p>
  const replies = log.data?.replies || []

  return <div className="space-y-3">
    <dl className="grid grid-cols-2 gap-2">
      {[['Time', `${data.minutes} min`], ['Messages', count(data.messages)], ['Cost', money(data.cost)], ['Tokens', count(data.input_tokens + data.output_tokens)]].map(([label, value]) =>
        <div key={label} className={card}><dt className={cardTitle}>{label}</dt><dd className="mt-0.5 text-lg font-bold tabular-nums">{value}</dd></div>)}
    </dl>
    <p className="text-[11px] text-muted-foreground">Cost is an estimate from list prices.</p>

    <section className={card} aria-label="Log">
      <h3 className={cardTitle}>Log</h3>
      {!replies.length ? <p className="mt-2 text-xs text-muted-foreground">No replies yet.</p> : <ol className="mt-2 space-y-2">
        {replies.map((reply) => <li key={reply.message_uuid} className="rounded-lg border p-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">#{reply.number} · {reply.agent ? `${reply.agent.name}${reply.agent.version ? ` v${reply.agent.version}` : ' (unsaved)'}` : 'Coach'}</span>
            <button type="button" className="font-semibold text-indigo-700 hover:underline dark:text-indigo-300" onClick={() => showReply(reply.message_uuid)}>Show</button>
          </div>
          <p className="mt-1 text-muted-foreground">{reply.playbooks.length ? reply.playbooks.map((book) => `${book.title}${typeof book.score === 'number' ? ` ${book.score.toFixed(2)}` : ''}`).join(', ') : 'No playbooks'}</p>
          <p className="text-muted-foreground">{reply.tools.length ? `Tools: ${reply.tools.map((tool) => tool.name).join(', ')}` : 'No tools'} · Face: {reply.face.emote || 'default'}</p>
          <p className="text-muted-foreground">{count(reply.input_tokens + reply.output_tokens)} tokens{reply.ms ? ` · ${(reply.ms / 1000).toFixed(1)} s` : ''}</p>
        </li>)}
      </ol>}
    </section>

    <section className={card} aria-label="Agents used">
      <h3 className={cardTitle}>Agents used</h3>
      {data.agents.length ? <ul className="mt-2 space-y-1 text-sm">{data.agents.map((agent) => <li key={agent.agent_uuid} className="flex justify-between gap-2"><span className="truncate">{agent.name}{agent.version ? ` v${agent.version}` : ''}</span><span className="text-muted-foreground">{agent.replies} {agent.replies === 1 ? 'reply' : 'replies'}</span></li>)}</ul> : <p className="mt-2 text-xs text-muted-foreground">None yet.</p>}
    </section>

    <section className={card} aria-label="Tool calls">
      <h3 className={cardTitle}>Tool calls</h3>
      {data.tools.length ? <ul className="mt-2 space-y-1 text-sm">{data.tools.map((tool) => <li key={tool.name} className="flex justify-between gap-2"><span className="truncate">{tool.name}</span><span className="text-muted-foreground">{tool.count}</span></li>)}</ul> : <p className="mt-2 text-xs text-muted-foreground">None yet.</p>}
    </section>

    <section className={card} aria-label="Pages visited">
      <h3 className={cardTitle}>Pages visited</h3>
      {data.pages.length ? <ul className="mt-2 space-y-1 text-sm">{data.pages.map((page) => <li key={page.path} className="truncate" title={page.path}>{page.title || page.path}</li>)}</ul> : <p className="mt-2 text-xs text-muted-foreground">None yet.</p>}
    </section>
  </div>
}
