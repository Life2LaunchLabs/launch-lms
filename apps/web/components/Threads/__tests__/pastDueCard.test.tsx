import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PastDueCard, recentReminder, reminderSentText, skippedText } from '@components/Threads/ThreadCards'

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const daisy = { id: 7, name: 'Daisy Ford', user_uuid: 'user_7' } as any
const line = { step_key: 'pick', title: 'Pick three careers', due_date: '2026-11-20', assignment_uuid: 'a1' }
const iso = (date: Date) => date.toISOString().replace('Z', '')

describe('FEED-738 a nudge stays sent after coming back', () => {
  test('a step nudged within the cooldown says when, instead of offering Nudge again', () => {
    const html = text(renderToStaticMarkup(<PastDueCard line={{ ...line, last_reminded_at: iso(new Date(Date.now() - 60 * 60 * 1000)) }} learner={daisy} orgId={1} />))
    expect(html).toContain('Reminder sent today')
    expect(html).not.toContain('Nudge Daisy')
  })

  test('a step never nudged, or nudged over a day ago, offers Nudge', () => {
    expect(text(renderToStaticMarkup(<PastDueCard line={line} learner={daisy} orgId={1} />))).toContain('Nudge Daisy')
    const old = iso(new Date(Date.now() - 2 * 24 * 60 * 60 * 1000))
    expect(text(renderToStaticMarkup(<PastDueCard line={{ ...line, last_reminded_at: old }} learner={daisy} orgId={1} />))).toContain('Nudge Daisy')
  })

  test('reminder times from the API are read as UTC', () => {
    const now = Date.parse('2026-12-07T12:00:00Z')
    expect(recentReminder('2026-12-07T02:00:00', now)?.toISOString()).toBe('2026-12-07T02:00:00.000Z')
    expect(recentReminder('2026-12-05T02:00:00', now)).toBe(null)
    expect(reminderSentText(null)).toBe('Reminder sent')
  })
})

describe('FEED-736 a nudge that cannot go out says why', () => {
  test('each skip reason reads as words, never a code', () => {
    expect(skippedText('not_waiting', 'Daisy')).toBe('Nothing is waiting on Daisy for this step now')
    expect(skippedText('no_chat', 'Daisy')).toContain('Daisy’s plan thread')
    expect(skippedText('no_account', 'Daisy')).toContain('no account')
    expect(skippedText('something_else', 'Daisy')).toBe('That reminder didn’t send')
  })
})
