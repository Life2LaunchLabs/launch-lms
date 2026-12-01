'use client'

import React from 'react'
import { ContextThreadRow, type ThreadContextKind } from '@components/Threads/library/ContextThreadRow'
import { chatTime } from '@components/Connect/chatTime'
import { getUriWithOrg, routePaths } from '@services/config/config'
import type { ThreadKind, ThreadRow } from '@services/connect/home'
import { tr } from '@/lib/tr'

/** How each thread context shows as a row (D-2). */
export const ROW_KIND: Record<ThreadKind, ThreadContextKind> = { plan: 'plan', group_plan: 'group', group: 'announcements', inbox: 'inbox', team: 'team', staff: 'org' }

/** Threads as D-2 rows in one card, each opening its thread. */
export default function ThreadList({ rows, orgslug, empty, label }: { rows: ThreadRow[]; orgslug: string; empty?: React.ReactNode; label: string }) {
  if (!rows.length) return <>{empty ?? <p className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">{tr('connect.home.no_threads', 'No threads yet.')}</p>}</>
  return <ul aria-label={label} className="flex flex-col rounded-3xl border border-border bg-card p-1.5">
    {rows.map((row) => <li key={row.conversation_uuid}>
      <ContextThreadRow kind={ROW_KIND[row.context.kind] || 'org'} title={row.context.title} context={row.context.line}
        latest={row.latest ? { who: row.latest.who, text: row.latest.text, room: row.latest.room_name } : null} time={chatTime(row.time)} unread={row.unread > 0}
        href={getUriWithOrg(orgslug, routePaths.org.chat(row.conversation_uuid))} />
    </li>)}
  </ul>
}
