import { describe, expect, test } from 'bun:test'
import { buildPlanFeed, stepLine } from '@components/Threads/plan/planFeed'
import type { ChatMessage } from '@services/connect/connect'
import type { PlanStepItem } from '@services/connect/planThread'

const salah = { id: 2, name: 'Salah Haddad', username: 'salah', user_uuid: 'user_2' }
const coach = { id: 1, name: 'Tea Cher', username: 'tea', user_uuid: 'user_1' }

function message(uuid: string, at: string, extra: Partial<ChatMessage> = {}): ChatMessage {
  return { message_uuid: uuid, kind: 'text', body: '', preview: '', creation_date: at, mine: false, sender: salah, refs: [], reactions: [], ...extra } as unknown as ChatMessage
}

function progress(uuid: string, at: string, events: { step_uuid: string; title: string; event: string; note?: string }[], sender = salah, mine = false): ChatMessage {
  return message(uuid, at, { kind: 'card', sender, mine, card: { type: 'plan_progress', goal_uuid: 'g', goal_title: 'Education Plan', started: false, events: events.map((event) => ({ ...event, at })) } as never })
}

function item(step_uuid: string, title: string, status: string, latest: ChatMessage, event?: PlanStepItem['event']): PlanStepItem {
  return { step_uuid, title, status, count: 1, unread: 0, latest, at: latest.creation_date, event: event ?? null }
}

describe('TH-7 plan thread feed (DEV-266)', () => {
  test('CN-35: steps one update touched show once, as one item with a line per step saying what happened', () => {
    const card = progress('m1', '2026-11-30T09:00:00Z', [
      { step_uuid: 's1', title: 'Career survey', event: 'turned_in' }, { step_uuid: 's2', title: 'Resume', event: 'turned_in' }])
    const feed = buildPlanFeed([], [item('s1', 'Career survey', 'submitted', card, { event: 'turned_in' }), item('s2', 'Resume', 'submitted', card, { event: 'turned_in' })])
    expect(feed).toHaveLength(1)
    const [entry] = feed
    expect(entry.kind).toBe('activity')
    if (entry.kind !== 'activity') return
    expect(entry.event).toBe('Salah turned in 2 steps')
    expect(entry.lines.map((line) => [line.title, line.label, line.state])).toEqual([['Career survey', 'Turned in', 'review'], ['Resume', 'Turned in', 'review']])
  })

  test('CN-35: different updates in one item say so; a step written about shows the newest line; plain messages stay loose', () => {
    const card = progress('m1', '2026-11-30T09:00:00Z', [{ step_uuid: 's1', title: 'Visit', event: 'finished' }, { step_uuid: 's2', title: 'Essay', event: 'turned_in' }])
    const reply = message('m2', '2026-11-30T10:00:00Z', { sender: coach, mine: true, preview: 'One page is plenty' })
    const hello = message('m0', '2026-11-30T08:00:00Z', { preview: 'Hi all' })
    const feed = buildPlanFeed([hello], [item('s1', 'Visit', 'completed', card, { event: 'finished' }), item('s2', 'Essay', 'submitted', card, { event: 'turned_in' }), item('s3', 'Budget', 'in_progress', reply)])
    expect(feed.map((entry) => entry.kind)).toEqual(['message', 'activity', 'activity'])
    const [, together, wrote] = feed
    if (together.kind !== 'activity' || wrote.kind !== 'activity') throw new Error('expected activity')
    expect(together.event).toBe('Salah updated 2 steps')
    expect(wrote.event).toBe('You wrote about a step')
    expect([wrote.lines[0].title, wrote.lines[0].label, wrote.lines[0].latest]).toEqual(['Budget', 'In progress', 'One page is plenty'])
  })

  test('CN-38: a note given with a review is on the step’s line', () => {
    const card = progress('m3', '2026-11-30T11:00:00Z', [{ step_uuid: 's2', title: 'Essay', event: 'approved', note: 'Strong opening' }], coach)
    const [entry] = buildPlanFeed([], [item('s2', 'Essay', 'completed', card, { event: 'approved', note: 'Strong opening' })])
    if (entry.kind !== 'activity') throw new Error('expected activity')
    expect(entry.event).toBe('Tea approved a step')
    expect([entry.lines[0].label, entry.lines[0].latest, entry.lines[0].state]).toEqual(['Approved', 'Strong opening', 'done'])
    expect(stepLine(card)).toEqual({ text: 'Tea approved it', note: 'Strong opening' })
  })

  test('CN-43: in a step’s view an update is one dated line about that step', () => {
    expect(stepLine(progress('m1', '2026-11-30T09:00:00Z', [{ step_uuid: 's2', title: 'Essay', event: 'turned_in' }], salah, true))).toEqual({ text: 'You turned it in', note: null })
    expect(stepLine(message('m9', '2026-11-30T09:00:00Z', { preview: 'Question' }))).toBe(null)
  })

  test('CN-44: the feed carries no progress, only what happened', () => {
    const card = progress('m1', '2026-11-30T09:00:00Z', [{ step_uuid: 's1', title: 'Visit', event: 'finished' }])
    const [entry] = buildPlanFeed([], [item('s1', 'Visit', 'completed', card, { event: 'finished' })])
    if (entry.kind !== 'activity') throw new Error('expected activity')
    expect(entry.lines.every((line) => !line.progress)).toBe(true)
  })

  test('opening a line narrows the thread to its step', () => {
    const opened: string[] = []
    const card = progress('m1', '2026-11-30T09:00:00Z', [{ step_uuid: 's1', title: 'Visit', event: 'finished' }])
    const [entry] = buildPlanFeed([], [item('s1', 'Visit', 'completed', card, { event: 'finished' })], (uuid) => opened.push(uuid))
    if (entry.kind !== 'activity') throw new Error('expected activity')
    entry.lines[0].onOpen?.()
    expect(opened).toEqual(['s1'])
  })
})
