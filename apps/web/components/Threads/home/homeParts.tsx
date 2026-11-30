'use client'

import React from 'react'
import { cn } from '@/lib/utils'
import { inOrgWords } from '@/lib/people'
import type { HomeAssignment, HomeThread } from '@services/school/threads'
import type { ThreadTarget } from '@components/Threads/ThreadView'

/** Where a staff home row opens on the Threads page. */
export function homeTarget(thread: HomeThread): ThreadTarget | null {
  if (thread.kind === 'group') return { kind: 'group', groupId: thread.group_id, plan: thread.plan || null }
  if (thread.kind === 'person') return { kind: 'person', userId: thread.user_id, plan: thread.plan || null }
  if (thread.kind === 'staff_room') return { kind: 'staff_room' }
  return null
}

/** The same thread, whatever opened it. */
export function sameThread(a: ThreadTarget, b: ThreadTarget) {
  if (a.kind !== b.kind) return false
  if (a.kind === 'group' && b.kind === 'group') return a.groupId === b.groupId && (a.plan || null) === (b.plan || null)
  if (a.kind === 'person' && b.kind === 'person') return a.userId === b.userId && (a.plan || null) === (b.plan || null)
  return true
}

const chip = 'inline-flex h-6 items-center rounded-full px-2.5 text-xs font-semibold'

/** CN-81, CN-83: what waits on staff in one thread: work to review, questions, learners past due. Nothing when nothing waits. */
export function NeedChips({ needs, className }: { needs: Partial<HomeAssignment['needs']>; className?: string }) {
  const items = [
    needs.review ? { key: 'review', text: `${needs.review} to review`, tone: 'bg-[var(--org-primary-color)]/12 text-[var(--org-primary-color)] dark:bg-[var(--org-primary-color)]/25 dark:text-foreground' } : null,
    needs.questions ? { key: 'questions', text: `${needs.questions} question${needs.questions === 1 ? '' : 's'}`, tone: 'bg-muted text-foreground' } : null,
    needs.late ? { key: 'late', text: `${needs.late} past due`, tone: 'bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300' } : null,
  ].filter(Boolean) as Array<{ key: string; text: string; tone: string }>
  if (!items.length) return null
  return <span className={cn('flex flex-wrap gap-1.5', className)}>{items.map((item) => <span key={item.key} className={cn(chip, item.tone)}>{item.text}</span>)}</span>
}

/** On the home: "Class of 2027 · 30 learners"; in the list, where the title names who: "Plan · 30 learners". */
export function assignmentLine(item: HomeAssignment, inList = false) {
  const count = item.learner_count
  const who = item.target.type === 'group' ? `${count} ${inOrgWords(count === 1 ? 'learner' : 'learners')}` : inOrgWords('one learner')
  return `${inList ? 'Plan' : item.target.name} · ${who}`
}
