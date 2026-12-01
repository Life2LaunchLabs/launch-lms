'use client'

import React from 'react'
import Link from 'next/link'
import { Building2, ClipboardList, HeartHandshake, Inbox, Megaphone, UserRound, Users } from 'lucide-react'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/tr'

/** What a thread is about (CN-02): every thread has exactly one. */
export type ThreadContextKind = 'plan' | 'portfolio' | 'group' | 'org' | 'team' | 'inbox' | 'announcements'

const MARKS: Record<ThreadContextKind, { icon: React.ElementType; tone: string; label: () => string }> = {
  plan: { icon: ClipboardList, tone: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300', label: () => tr('threads.context.plan', 'Plan') },
  portfolio: { icon: UserRound, tone: 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300', label: () => tr('threads.context.portfolio', 'Portfolio') },
  group: { icon: Users, tone: 'bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300', label: () => tr('threads.context.group', 'Group') },
  org: { icon: Building2, tone: 'bg-slate-100 text-slate-700 dark:bg-slate-500/20 dark:text-slate-200', label: () => tr('threads.context.org', 'Organization') },
  announcements: { icon: Megaphone, tone: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300', label: () => tr('threads.context.announcements', 'Announcements') },
  team: { icon: HeartHandshake, tone: 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300', label: () => tr('threads.context.team', 'Your team') },
  inbox: { icon: Inbox, tone: 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300', label: () => tr('threads.context.inbox', 'Inbox') },
}

/** A context's square mark, as thread rows and thread headers show it. */
export function ContextMark({ kind, size = 'md' }: { kind: ThreadContextKind; size?: 'sm' | 'md' }) {
  const mark = MARKS[kind] || MARKS.org
  const Icon = mark.icon
  return <span aria-hidden="true" className={cn('flex shrink-0 items-center justify-center', size === 'md' ? 'h-10 w-10 rounded-xl' : 'h-8 w-8 rounded-lg', mark.tone)}>
    <Icon size={size === 'md' ? 18 : 15} strokeWidth={2.2} />
  </span>
}

export interface ContextThreadRowProps {
  kind: ThreadContextKind
  /** The thread's name: the plan, the group, "My portfolio". */
  title: string
  /** Where it sits: "Lincoln High · Resume draft", "With Mom and Coach Dee · Projects". */
  context?: string | null
  /** The newest line, with who wrote it. */
  /** `room` names the room the line came from when it isn't the Main thread (CN-16): "My team", "Staff notes". */
  latest?: { who?: string | null; text: string; room?: string | null } | null
  /** "20m", "Tue": when it last moved. */
  time?: string | null
  unread?: boolean
  active?: boolean
  href?: string
  onOpen?: () => void
  /** Replaces the context mark, e.g. with an organization's logo. */
  mark?: React.ReactNode
  className?: string
}

/**
 * D-2 Context thread row: one thread with its context, its latest line and whether it's unread.
 * Learner Recent threads, All threads and an organization's or person's thread list use it.
 */
export function ContextThreadRow({ kind, title, context, latest, time, unread = false, active = false, href, onOpen, mark, className }: ContextThreadRowProps) {
  const label = MARKS[kind]?.label() || ''
  const body = <>
    {mark ?? <ContextMark kind={kind} />}
    <span className="min-w-0 flex-1">
      <span className="flex items-baseline gap-2">
        <span className={cn('truncate text-[15px] leading-5', unread ? 'font-black' : 'font-bold')}>{title}</span>
        {time ? <span className={cn('ml-auto shrink-0 text-xs', unread ? 'font-bold text-foreground' : 'text-muted-foreground')}>{time}</span> : null}
      </span>
      {context ? <span className="block truncate text-xs leading-5 text-muted-foreground">{context}</span> : null}
      <span className="flex items-center gap-2">
        <span className={cn('min-w-0 flex-1 truncate text-sm leading-5', unread ? 'text-foreground' : 'text-muted-foreground')}>
          {latest ? <>{latest.room ? <span className="font-semibold">[{latest.room}] </span> : null}{latest.who ? `${latest.who}: ` : ''}{latest.text}</> : <span className="italic">{tr('threads.row.nothing_yet', 'Nothing here yet')}</span>}
        </span>
        {unread ? <span className="h-2 w-2 shrink-0 rounded-full bg-blue-600 dark:bg-blue-400"><span className="sr-only">{tr('threads.row.unread', 'Unread')}</span></span> : null}
      </span>
    </span>
  </>
  const classes = cn(
    'flex w-full items-start gap-3 rounded-2xl px-3 py-3 text-left transition-colors hover:bg-foreground/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--org-primary-color)]',
    active && 'bg-[var(--org-primary-color)]/15 hover:bg-[var(--org-primary-color)]/20', className,
  )
  const name = `${title}${label ? `, ${label}` : ''}${unread ? `, ${tr('threads.row.unread', 'Unread')}` : ''}`
  if (href) return <Link href={href} onClick={onOpen} aria-current={active ? 'page' : undefined} aria-label={name} className={classes} data-thread-row={kind}>{body}</Link>
  return <button type="button" onClick={onOpen} aria-current={active ? 'true' : undefined} aria-label={name} className={classes} data-thread-row={kind}>{body}</button>
}

export default ContextThreadRow
