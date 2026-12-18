'use client'

import useSWR from 'swr'
import { sandboxApi, sandboxKeys, type SandboxReply } from '@services/coach/sandbox'
import { cn } from '@/lib/utils'
import { card, quiet, showLink } from './parts'

export function useSandboxLog(on = true) {
  return useSWR(on ? sandboxKeys.log : null, sandboxApi.log, { refreshInterval: 5000 })
}

export type UsageSection = 'tools' | 'playbooks' | 'face' | 'model'
type Use = { reply: SandboxReply; what: string }

export const replyTime = (at: string) => new Date(at.endsWith('Z') ? at : `${at}Z`).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
const short = (value: unknown) => {
  const text = typeof value === 'string' ? value : JSON.stringify(value ?? {})
  return text.length > 90 ? `${text.slice(0, 89)}…` : text
}

/** `name` for every face at once (the Face panel's In this session). */
export const ANY = '*'

/** What one tool, playbook or face did in this session, reply by reply (CO-10 R7). `name` is its key, title or emote. */
export function usesOf(section: UsageSection, name: string, replies: SandboxReply[]): Use[] {
  const uses: Use[] = []
  for (const reply of replies) {
    if (section === 'tools') reply.tools.filter((tool) => tool.name === name).forEach((tool) => uses.push({ reply, what: `${short(tool.call)}${tool.result !== undefined ? ` → ${short(tool.result)}` : ''}` }))
    else if (section === 'playbooks') reply.playbooks.filter((book) => book.title === name || book.playbook_uuid === name).forEach((book) => uses.push({
      reply, what: book.how === 'always' ? 'Always on' : `Similarity ${typeof book.score === 'number' ? book.score.toFixed(2) : '–'}${reply.asked ? ` to “${short(reply.asked)}”` : ''}`,
    }))
    else if (section === 'face' && (name === ANY || (reply.face.emote || 'idle') === name)) uses.push({ reply, what: `${name === ANY ? `${reply.face.emote || 'idle'} · ` : ''}${reply.face.why || 'Coach picked it'}` })
  }
  return uses
}

/** Show (R7): scrolls the chat to that reply, whose details carry its id. */
export function showReply(messageUuid: string) {
  document.querySelector(`[data-sandbox-reply="${CSS.escape(messageUuid)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

/** R4/In this session: on the one tool, playbook or face that is open (DEV-381). */
export default function InThisSession({ section, name, verb = 'Used' }: { section: UsageSection; name: string; verb?: string }) {
  const log = useSandboxLog()
  const replies = log.data?.replies || []
  const uses = usesOf(section, name, replies)
  const replied = new Set(uses.map((use) => use.reply.message_uuid)).size
  return <section aria-label="In this session" className="mt-5">
    <div className="mb-2 flex items-baseline justify-between gap-2">
      <h3 className="text-[15px] font-bold text-foreground">In this session</h3>
      {replies.length ? <span className={quiet}>{name === ANY ? `${uses.length} ${uses.length === 1 ? 'face' : 'faces'} in ${replies.length} ${replies.length === 1 ? 'reply' : 'replies'}` : `${verb} in ${replied} of ${replies.length} ${replies.length === 1 ? 'reply' : 'replies'}`}</span> : null}
    </div>
    {!replies.length ? <p className={quiet}>Nothing yet. Chat with Coach as the learner to see what it uses.</p>
      : !uses.length ? <p className={quiet}>Not used yet.</p>
        : <UsageRows uses={uses} />}
  </section>
}

export function UsageRows({ uses }: { uses: Use[] }) {
  return <ul className={cn(card, 'divide-y divide-border overflow-hidden')}>
    {uses.map(({ reply, what }, index) => <li key={`${reply.message_uuid}:${index}`} className="flex items-start gap-3 px-4 py-2.5">
      <span className="min-w-0 flex-1"><span className="block text-[13px] font-semibold text-foreground">Reply {reply.number} · {replyTime(reply.at)}</span><span className="block text-xs leading-4 text-muted-foreground">{what}</span></span>
      <button type="button" className={showLink} onClick={() => showReply(reply.message_uuid)}>Show</button>
    </li>)}
  </ul>
}
