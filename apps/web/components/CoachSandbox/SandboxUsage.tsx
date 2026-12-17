'use client'

import useSWR from 'swr'
import { sandboxApi, sandboxKeys, type SandboxReply } from '@services/coach/sandbox'
import { card, cardTitle } from './SandboxScenario'

export function useSandboxLog(on = true) {
  return useSWR(on ? sandboxKeys.log : null, sandboxApi.log, { refreshInterval: 5000 })
}

type Use = { name: string; replies: { reply: SandboxReply; what: string; score?: number | null }[] }

const time = (at: string) => new Date(at.endsWith('Z') ? at : `${at}Z`).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

/** What each tool, playbook or face did in this session, per reply (CO-10 R7). */
export function sessionUses(section: string, replies: SandboxReply[]): Use[] {
  const uses = new Map<string, Use>()
  const add = (name: string, reply: SandboxReply, what: string, score?: number | null) => {
    const use = uses.get(name) || { name, replies: [] }
    use.replies.push({ reply, what, score })
    uses.set(name, use)
  }
  for (const reply of replies) {
    if (section === 'tools') reply.tools.forEach((tool) => add(tool.name, reply, JSON.stringify(tool.call || {}).slice(0, 80)))
    else if (section === 'playbooks') reply.playbooks.forEach((book) => add(book.title, reply, book.how === 'always' ? 'Always on' : 'Matched', book.score))
    else if (section === 'face') add(reply.face.emote || 'default', reply, reply.face.why || '')
    else if (section === 'model') add(reply.model || 'Unknown model', reply, `${reply.input_tokens + reply.output_tokens} tokens`)
  }
  return [...uses.values()]
}

/** Show (R7): scrolls the chat to that reply, whose details carry its id. */
export function showReply(messageUuid: string) {
  document.querySelector(`[data-sandbox-reply="${CSS.escape(messageUuid)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

export default function SandboxUsage({ section }: { section: string }) {
  const log = useSandboxLog()
  const replies = log.data?.replies || []
  const uses = sessionUses(section, replies)
  return <section className={card} aria-label="In this session">
    <h3 className={cardTitle}>In this session</h3>
    {!replies.length ? <p className="mt-2 text-xs text-muted-foreground">Nothing yet. Chat with Coach as the learner to see what it uses.</p>
      : !uses.length ? <p className="mt-2 text-xs text-muted-foreground">Not used in any of {replies.length} {replies.length === 1 ? 'reply' : 'replies'}.</p>
        : <ul className="mt-2 space-y-3">{uses.map((use) => <li key={use.name}>
          <p className="text-sm font-semibold">{use.name} <span className="font-normal text-muted-foreground">· Used in {use.replies.length} of {replies.length} {replies.length === 1 ? 'reply' : 'replies'}</span></p>
          <ul className="mt-1 divide-y rounded-lg border">
            {use.replies.map(({ reply, what, score }, index) => <li key={`${reply.message_uuid}:${index}`} className="flex items-center gap-2 px-2 py-1.5 text-xs">
              <span className="w-6 shrink-0 font-semibold tabular-nums">#{reply.number}</span>
              <span className="shrink-0 text-muted-foreground">{time(reply.at)}</span>
              <span className="min-w-0 flex-1 truncate">{what}{typeof score === 'number' ? ` · ${score.toFixed(2)}` : ''}</span>
              <button type="button" className="shrink-0 font-semibold text-indigo-700 hover:underline dark:text-indigo-300" onClick={() => showReply(reply.message_uuid)}>Show</button>
            </li>)}
          </ul>
        </li>)}</ul>}
  </section>
}
