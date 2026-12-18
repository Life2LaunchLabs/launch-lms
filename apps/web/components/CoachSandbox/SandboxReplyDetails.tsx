'use client'

import { useState } from 'react'
import { BookOpen, Smile, Wrench } from 'lucide-react'
import type { SandboxTool } from '@services/coach/sandbox'
import { useSandboxLog } from './SandboxUsage'
import { focusSandboxSection, useSandboxState } from './sandboxStore'

// Launch tokens (DEV-381): the brand's soft tint in light and dark, not a fixed indigo.
const chip = 'inline-flex max-w-full items-center gap-1 rounded-full border border-border bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand-ink'
const note = 'basis-full whitespace-pre-wrap break-words rounded-lg bg-muted p-2 text-[11px] leading-4 text-muted-foreground'
/** A tool call's trace name, as the tool the Tools panel lists. */
const TOOL_KEY: Record<string, string> = { open_page: 'open_pages' }

function ToolChip({ tool }: { tool: SandboxTool }) {
  const [open, setOpen] = useState(false)
  function tap() {
    setOpen(!open)
    if (open) return
    if (tool.name === 'search_playbooks') focusSandboxSection('playbooks')
    else focusSandboxSection('tools', TOOL_KEY[tool.name] || tool.name)
  }
  return <span className="contents">
    <button type="button" className={chip} aria-expanded={open} onClick={tap}><Wrench aria-hidden className="h-3 w-3" />{tool.name}</button>
    {open ? <pre className={`${note} overflow-x-auto font-mono`}>{`Call: ${JSON.stringify(tool.call ?? {}, null, 1)}\nResult: ${JSON.stringify(tool.result ?? null, null, 1)}`}</pre> : null}
  </span>
}

function FaceChip({ emote, why }: { emote: string; why?: string }) {
  const [open, setOpen] = useState(false)
  return <span className="contents">
    <button type="button" className={chip} aria-expanded={open} aria-label={`Face: ${emote}. Why`} onClick={() => setOpen(!open)}><Smile aria-hidden className="h-3 w-3" />{emote}</button>
    {open ? <span className={note}>{why || 'Coach picked it for this reply'}</span> : null}
  </span>
}

/** Details in chat (CO-10 R8): under each of Coach's replies, its face (tap for why), its playbooks and its tool calls. */
export default function SandboxReplyDetails({ messageId }: { messageId: string }) {
  const { active, details } = useSandboxState()
  const log = useSandboxLog(active && details)
  const reply = log.data?.replies.find((item) => item.message_uuid === messageId)
  if (!active || !details || !reply) return null
  return <div data-sandbox-reply={messageId} className="mt-1 flex flex-wrap gap-1" aria-label="What went into this reply">
    <FaceChip emote={reply.face.emote || 'idle'} why={reply.face.why} />
    {reply.playbooks.map((book, index) => <span key={`${book.title}:${index}`} className={chip}><BookOpen aria-hidden className="h-3 w-3" /><span className="truncate">{book.title}</span>{typeof book.score === 'number' ? ` ${book.score.toFixed(2)}` : ''}</span>)}
    {reply.tools.map((tool, index) => <ToolChip key={`${tool.name}:${index}`} tool={tool} />)}
  </div>
}
