'use client'

import { FormEvent, useEffect, useRef, useState } from 'react'
import { Archive, Brain, Check, ChevronDown, ChevronRight, Loader2, MoreHorizontal, Pencil, Plus, Radio, X } from 'lucide-react'
import { Button } from '@components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@components/ui/dropdown-menu'
import { Input } from '@components/ui/input'
import { CornersOut } from '@phosphor-icons/react'
import { useHub } from '../HubContext'
import type { HubConversationSummary, HubEditRun } from '@services/hub/advisor'
import HubConversationHistory from './HubConversationHistory'
import { CoachFace } from '../library/CoachFace'
import type { CoachEmote } from '../library/coachFaces'

import { tr } from '@/lib/tr'
import { usePageTitle } from '@components/Contexts/PageTitleContext'
import { PAGE_TITLE_FORMAT } from '@services/routing/pageTitles'

/** What Coach is looking at: the most specific part of the page's title, such as the goal's name. */
export function lookingAt(pageTitle?: string) {
  const last = (pageTitle || '').split(PAGE_TITLE_FORMAT.separator).at(-1)?.trim() || ''
  return last === 'Coach' ? '' : last
}

type Panel = 'history' | 'session' | null

export default function HubHeader({
  conversationUuid,
  conversationStarted = false,
  title,
  conversations,
  loading,
  disabled,
  onHistoryOpen,
  onNew,
  onSelect,
  onOpenResources,
  onRename,
  onArchive,
  face = 'idle',
  note,
  onOpenMemories,
  editRun,
  onStopEditing,
  onUpdateEditGoal,
  onTuck,
  onEnd,
}: {
  conversationUuid: string | null
  conversationStarted?: boolean
  title: string
  conversations: HubConversationSummary[]
  loading: boolean
  disabled: boolean
  onHistoryOpen: () => void
  onNew: () => void
  // ESLint's base rule treats TypeScript callback parameter names as runtime bindings.
  // eslint-disable-next-line no-unused-vars
  onSelect: (_conversationUuid: string) => void
  // eslint-disable-next-line no-unused-vars
  onOpenResources: (_conversationUuid: string) => void
  // eslint-disable-next-line no-unused-vars
  onRename: (_title: string) => Promise<void>
  onArchive: () => Promise<void>
  /** Coach's face right now (CH-52): thinking while replying, oops on a failed reply, else the face of the latest reply. */
  face?: CoachEmote
  /** What Coach is doing while it replies (CO-12 R2), shown under its face until the words arrive. */
  note?: string
  /** Opens Coach memories, where the learner can see and delete what Coach remembers. */
  onOpenMemories?: () => void
  editRun?: HubEditRun | null
  onStopEditing?: () => void
  // eslint-disable-next-line no-unused-vars
  onUpdateEditGoal?: (goal: string) => Promise<void>
  /** Puts the page back, keeping the conversation at the edge. */
  onTuck: () => void
  /** Ends the conversation and closes Coach. */
  onEnd: () => void
}) {
  const hasConversation = conversationStarted || Boolean(conversationUuid)
  // On a computer the hide arrow already puts Coach away, so the panel offers Full screen instead of an X;
  // full screen's X goes back to the panel (DEV-355). Phones keep the X that ends the conversation.
  const hub = useHub()
  const full = Boolean(hub?.fullScreen)
  const setFull = hub?.setFullScreen
  const looking = lookingAt(usePageTitle()?.title)
  const status = face === 'thinking' ? note || tr('coach.hub_conversation.thinking', 'Thinking…') : looking ? tr('coach.hub_header.looking_at', 'Looking at: {{page}}', { page: looking }) : ''
  const sessionModeLabel = editRun?.scope.kind === 'new_goal' ? tr('lit.hub_header.creating_a_goal', 'Creating a goal') : tr('lit.hub_header.planning', 'Planning')
  const [panel, setPanel] = useState<Panel>(null)
  const [renaming, setRenaming] = useState(false)
  const [renameValue, setRenameValue] = useState(title)
  const [goalEditing, setGoalEditing] = useState(false)
  const [goalValue, setGoalValue] = useState(editRun?.goal || '')
  const [goalSaving, setGoalSaving] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!panel) return
    const closeOnOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setPanel(null)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPanel(null)
    }
    document.addEventListener('pointerdown', closeOnOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [panel])

  useEffect(() => {
    setGoalValue(editRun?.goal || '')
    setGoalEditing(false)
  }, [editRun?.goal, editRun?.run_uuid])

  const toggleHistory = () => {
    if (panel !== 'history') onHistoryOpen()
    setPanel((current) => current === 'history' ? null : 'history')
  }

  const submitRename = async (event: FormEvent) => {
    event.preventDefault()
    const normalized = renameValue.trim()
    if (!normalized) return
    try {
      await onRename(normalized)
      setRenaming(false)
    } catch {
      // The conversation surface owns and announces the request error.
    }
  }

  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-[var(--z-sticky-header)]">
      <div ref={rootRef} className={`pointer-events-auto mx-auto w-full max-w-[50rem] px-3 sm:px-4`}>
        <header className="flex h-14 items-center gap-0.5" aria-label={tr('coach.hub_header.coach_conversation_navigation', 'Coach conversation navigation')}>
          {full ? null : <Button type="button" size="icon" variant="ghost" className="h-9 w-9 shrink-0" onClick={onTuck} aria-label={tr('coach.hub_header.show_the_page', 'Show the page')}>
            <ChevronRight className="h-4 w-4" />
          </Button>}
          <CoachFace emote={face} size={36} className="mx-0.5 shrink-0" label={face === 'thinking' ? tr('coach.hub_header.coach_is_thinking', 'Coach is thinking') : undefined} />
          {renaming && conversationUuid ? (
            <form className="flex min-w-0 flex-1 items-center gap-1.5" onSubmit={submitRename}>
              <Input value={renameValue} onChange={(event) => setRenameValue(event.target.value)} maxLength={120} autoFocus aria-label={tr('coach.hub_header.conversation_title', 'Conversation title')} className="h-8 min-w-0 border-0 bg-muted/70 shadow-none focus-visible:ring-1" />
              <Button type="submit" size="sm" className="h-8">{tr('coach.hub_memory_items.save', 'Save')}</Button>
              <Button type="button" size="sm" variant="ghost" className="h-8" onClick={() => { setRenameValue(title); setRenaming(false) }}>{tr('coach.hub_memory_items.cancel', 'Cancel')}</Button>
            </form>
          ) : (
            // Coach is named once, here, with what it is looking at or that it is thinking (CH-30, CH-31, CH-33).
            <div className="flex min-w-0 flex-col">
              {!hasConversation ? (
                // Coach home already lists past conversations, so the switcher only appears inside a chat.
                <span className="truncate px-1.5 text-sm font-semibold leading-5">{tr('coach.hub_shell.coach', 'Coach')}</span>
              ) : (
                <button type="button" className="flex min-w-0 items-center gap-1 rounded-md px-1.5 text-left text-sm font-semibold leading-5 hover:bg-muted/60 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring" onClick={toggleHistory} aria-expanded={panel === 'history'} aria-label={tr('coach.hub_header.your_chats_title', 'Your chats with Coach. This one: {{title}}', { title })} title={title}>
                  <span className="truncate">{tr('coach.hub_shell.coach', 'Coach')}</span>
                  <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform ${panel === 'history' ? 'rotate-180' : ''}`} />
                </button>
              )}
              {status ? <span className="truncate px-1.5 text-xs leading-4 text-muted-foreground" data-coach-status>{status}</span> : null}
            </div>
          )}
          <div className="flex-1" />
          {!renaming && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="ghost" size="icon" className="h-8 w-8" disabled={disabled} aria-label={tr('coach.hub_header.conversation_options', 'Conversation options')}>
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuItem onSelect={() => { setPanel(null); onNew() }}>
                  <Plus />{' '}{tr('coach.hub_header.new_chat', 'New chat')}
                </DropdownMenuItem>
                {conversationUuid ? <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => { setPanel(null); setRenameValue(title); setRenaming(true) }}>
                    <Pencil />{' '}{tr('coach.hub_header.rename', 'Rename')}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => void onArchive()}>
                    <Archive />{' '}{tr('coach.hub_header.archive', 'Archive')}
                  </DropdownMenuItem>
                </> : null}
                {onOpenMemories ? <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => { setPanel(null); onOpenMemories() }}>
                    <Brain />{' '}{tr('coach.hub_header.coach_memories', 'Coach memories')}
                  </DropdownMenuItem>
                </> : null}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {full && setFull ? <Button type="button" variant="ghost" size="icon" className="h-9 w-9" onClick={() => setFull(false)} aria-label={tr('coach.hub_header.back_to_the_side_panel', 'Back to the side panel')} data-coach-full-exit>
            <X className="h-4 w-4" />
          </Button> : setFull ? <Button type="button" variant="ghost" size="icon" className="h-9 w-9" onClick={() => setFull(true)} aria-label={tr('coach.hub_header.full_screen', 'Full screen')} title={tr('coach.hub_header.full_screen', 'Full screen')} data-coach-full-enter>
            <CornersOut size={16} weight="bold" aria-hidden="true" />
          </Button> : <Button type="button" variant="ghost" size="icon" className="h-9 w-9" onClick={onEnd} aria-label={hasConversation ? tr('coach.hub_header.end_conversation', 'End conversation') : tr('coach.hub_header.close_coach', 'Close Coach')}>
            <X className="h-4 w-4" />
          </Button>}
        </header>
        {editRun?.status === 'active' ? <div className="flex h-8 items-center gap-2 border-l-2 border-violet-400 pl-2 text-xs">
          <Radio className="h-3 w-3 shrink-0 text-violet-500" aria-hidden="true" />
          <button type="button" onClick={() => setPanel((current) => current === 'session' ? null : 'session')} className="group/session flex min-w-0 flex-1 items-center gap-1 text-left" aria-expanded={panel === 'session'}>
            <span className="min-w-0 flex-1 truncate"><span className="mr-1.5 font-semibold text-violet-700 dark:text-violet-300">{sessionModeLabel}:</span><span className="text-muted-foreground">{editRun.goal}</span></span>
            <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform ${panel === 'session' ? 'rotate-180' : ''}`} />
          </button>
          <button type="button" onClick={onStopEditing} className="shrink-0 rounded-full border border-border px-2 py-1 text-[10px] font-semibold text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring" aria-label={tr('coach.hub_header.end_focused_session_for_label', 'End focused session for {{label}}', { label: editRun.scope.label })}>{tr('coach.hub_header.end', 'End')}</button>
        </div> : null}

        {panel === 'session' && editRun?.status === 'active' ? <div className="absolute inset-x-4 top-[4.75rem] z-[var(--z-popover)] rounded-xl border border-border bg-popover p-3 shadow-lg sm:inset-x-5">
          <div><p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{tr('coach.hub_header.scope', 'Scope')}</p><p className="mt-1 text-xs leading-5 text-muted-foreground">{editRun.scope.kind === 'new_goal' ? tr('coach.hub_header.a_new_personal_goal', 'A new personal goal') : tr('coach.hub_header.your_goal_label', 'Your goal: {{label}}', { label: editRun.scope.label })}</p></div>
          <form className="mt-3" onSubmit={async (event) => { event.preventDefault(); if (!goalValue.trim() || !onUpdateEditGoal) return; setGoalSaving(true); try { await onUpdateEditGoal(goalValue.trim()); setGoalEditing(false) } finally { setGoalSaving(false) } }}>
            <label htmlFor="hub-session-goal" className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{tr('coach.hub_header.goal', 'Goal')}</label>
            <textarea id="hub-session-goal" value={goalValue} onFocus={() => setGoalEditing(true)} onChange={(event) => setGoalValue(event.target.value)} maxLength={500} className="mt-1 min-h-16 w-full resize-y rounded-lg border border-border bg-background px-2.5 py-2 text-xs leading-5 outline-none transition focus:ring-2 focus:ring-ring" />
            {goalEditing || goalValue !== editRun.goal ? <div className="mt-2 flex justify-end gap-1"><Button type="button" variant="ghost" size="sm" className="h-7 text-xs" disabled={goalSaving} onClick={() => { setGoalValue(editRun.goal); setGoalEditing(false) }}>{tr('coach.hub_memory_items.cancel', 'Cancel')}</Button><Button type="submit" size="sm" className="h-7 gap-1 text-xs" disabled={goalSaving || !goalValue.trim() || goalValue.trim() === editRun.goal}>{goalSaving ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}{tr('coach.hub_memory_items.save', 'Save')}</Button></div> : null}
          </form>
        </div> : null}

        {panel === 'history' && hasConversation && (
          <HubConversationHistory
            conversations={conversations}
            activeConversationUuid={conversationUuid}
            loading={loading}
            disabled={disabled}
            onSelect={(uuid) => { setPanel(null); onSelect(uuid) }}
            onOpenResources={(uuid) => { setPanel(null); onOpenResources(uuid) }}
          />
        )}
      </div>
    </div>
  )
}
