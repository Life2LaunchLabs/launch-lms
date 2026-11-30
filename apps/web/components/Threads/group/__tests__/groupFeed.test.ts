import { describe, expect, test } from 'bun:test'
import { groupDot, groupFeed, groupLineText, nameList, opensToNames, timeRange } from '@components/Threads/group/groupFeed'
import type { AssignmentStep } from '@services/assignments/assignments'
import type { GroupStepLine } from '@services/school/threads'

const person = (id: number, name: string) => ({ id, name, username: name.toLowerCase() })
const maya = person(2, 'Maya Rios'); const jordan = person(3, 'Jordan Kim'); const ana = person(4, 'Ana Pérez'); const omar = person(5, 'Omar Bakr')
const coach = person(1, 'Tea Cher')

function step(key: string, title: string, counts: Partial<AssignmentStep['counts']> = {}): AssignmentStep {
  return { key, title, counts: { done: 0, review: 0, behind: 0, open: 0, locked: 0, ...counts }, who: {} } as unknown as AssignmentStep
}

function line(event: GroupStepLine['event'], learners: typeof maya[], at = '2026-11-30T17:44:00Z', by: typeof coach | null = null): GroupStepLine {
  return { event, first_at: '2026-11-30T16:02:00Z', last_at: at, count: learners.length, by, learners }
}

describe('TH-4 group thread (DEV-267)', () => {
  test('CN-91: each step shows once, at its newest activity, with done out of total, to review and past due', () => {
    const steps = [step('visit', 'Campus visit', { done: 12 }), step('essay', 'Essay', { done: 4, review: 6 }), step('budget', 'Budget')]
    const feed = groupFeed({ steps, total: 30, ended: false, toReview: { essay: 6 }, pastDue: { essay: 3 },
      latest: { visit: { who: 'Maya', text: 'Can I go Friday?', at: '2026-11-30T18:00:00Z' } },
      activity: { essay: [line('turned_in', [maya, jordan, ana, omar])], visit: [line('finished', [maya], '2026-11-30T15:00:00Z')] } })
    // The budget step had nothing happen yet, so it isn't in the feed; the visit's newest activity is Maya's message.
    expect(feed.map((item) => item.lines[0].title)).toEqual(['Essay', 'Campus visit'])
    expect(feed.map((item) => item.event)).toEqual(['4 participants turned in a step', 'Maya wrote about a step'])
    expect(feed[0].lines[0].progress).toEqual({ done: 4, total: 30, toReview: 6, pastDue: 3 })
    expect(feed[0].lines[0].state).toBe('review')
    expect(feed[1].lines[0].latest).toBe('Can I go Friday?')
  })

  test('CN-91: steps the same learners updated the same way together are one item with a line per step', () => {
    const feed = groupFeed({ steps: [step('a', 'Strengths', { done: 1 }), step('b', 'Assessments', { done: 1 })], total: 7, ended: false, toReview: {}, pastDue: {}, latest: {},
      activity: { a: [line('finished', [maya], '2026-11-30T17:40:00Z')], b: [line('finished', [maya], '2026-11-30T17:41:00Z')] } })
    expect(feed.length).toBe(1)
    expect(feed[0].event).toBe('Maya finished 2 steps')
    expect(feed[0].lines.map((item) => item.title)).toEqual(['Strengths', 'Assessments'])
  })

  test('CN-91: an ended assignment counts no one past due, and a step everyone finished is done', () => {
    const [item] = groupFeed({ steps: [step('visit', 'Campus visit', { done: 2, behind: 1 })], total: 2, ended: true, toReview: {}, pastDue: {}, latest: {},
      activity: { visit: [line('finished', [maya, jordan])] } })
    expect(item.lines[0].progress?.pastDue).toBe(0)
    expect(groupDot({ done: 2, total: 2, toReview: 0, pastDue: 0 })).toBe('done')
  })

  test('CN-95: an update is a dated line with a count that opens to the names; a few learners are named', () => {
    const many = line('turned_in', [maya, jordan, ana, omar])
    expect(groupLineText(many)).toBe('4 participants turned it in')
    expect(opensToNames(many)).toBe(true)
    const few = line('finished', [maya, jordan, ana])
    expect(groupLineText(few)).toBe('Maya, Jordan and Ana finished it')
    expect(opensToNames(few)).toBe(false)
    expect(timeRange('2026-11-30T16:02:00Z', '2026-11-30T17:44:00Z').includes('–')).toBe(true)
    expect(timeRange('2026-11-30T17:44:00Z', '2026-11-30T17:44:00Z').includes('–')).toBe(false)
  })

  test('CN-95: what staff did names who did it, "You" for the viewer', () => {
    expect(groupLineText(line('approved', [maya], undefined, coach), 1)).toBe('You approved it for Maya')
    expect(groupLineText(line('changes', [maya, jordan], undefined, coach))).toBe('Tea asked Maya and Jordan for changes')
    expect(nameList(['Maya'])).toBe('Maya')
  })
})
