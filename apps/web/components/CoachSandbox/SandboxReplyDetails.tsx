'use client'

import { useState } from 'react'
import { BookOpen, Smile, Wrench } from 'lucide-react'
import type { SandboxTool } from '@services/coach/sandbox'
import { useSandboxLog } from './SandboxUsage'
import { focusSandboxSection, useSandboxState } from './sandboxStore'

const chip = 'inline-flex max-w-full items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200'

function ToolChip({ tool }: { tool: SandboxTool }) {
  const [open, setOpen] = useState(false)
  return <span className="contents">
    <button type="button" className={chip} aria-expanded={open} onClick={() => { setOpen(!open); if (!open) focusSandboxSection('tools') }}><Wrench aria-hidden className="h-3 w-3" />{tool.name}</button>
    {open ? <pre className="basis-full overflow-x-auto whitespace-pre-wrap break-words rounded-lg bg-muted/70 p-2 text-[11px] leading-4">{`Call: ${JSON.stringify(tool.call ?? {}, null, 1)}\nResult: ${JSON.stringify(tool.result ?? null, null, 1)}`}</pre> : null}
  </span>
}

/** Details in chat (CO-10 R8): under each of Coach's replies, its face and why, its playbooks and its tool calls. */
export default function SandboxReplyDetails({ messageId }: { messageId: string }) {
  const { active, details } = useSandboxState()
  const log = useSandboxLog(active && details)
  const reply = log.data?.replies.find((item) => item.message_uuid === messageId)
  if (!active || !details || !reply) return null
  return <div data-sandbox-reply={messageId} className="mt-1 flex flex-wrap gap-1" aria-label="What went into this reply">
    <span className={chip} title={reply.face.why}><Smile aria-hidden className="h-3 w-3" />{reply.face.emote || 'default'}{reply.face.why ? ` · ${reply.face.why}` : ''}</span>
    {reply.playbooks.map((book, index) => <span key={`${book.title}:${index}`} className={chip}><BookOpen aria-hidden className="h-3 w-3" /><span className="truncate">{book.title}</span>{typeof book.score === 'number' ? ` ${book.score.toFixed(2)}` : ''}</span>)}
    {reply.tools.map((tool, index) => <ToolChip key={`${tool.name}:${index}`} tool={tool} />)}
  </div>
}
