import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { CoachRoomsList } from '@components/Hub/coach/CoachRooms'
import { CoachRoomBar, CoachRoomView, roomTimeline } from '@components/Hub/coach/CoachRoom'
import { toggledTags } from '@components/Hub/coach/ChatTags'
import { coachListRows, newChatPlaceholder, newChatStart, planContext, type CoachChat, type CoachRoomsList as List } from '@services/hub/coachRooms'
import { askHubAdvisor, recordHubSearch } from '@services/hub/advisor'

const noop = () => {}
const plan = { key: 'plan:goal_1', kind: 'plan' as const, label: 'Senior portfolio' }
const portfolio = { key: 'portfolio', kind: 'portfolio' as const, label: 'My portfolio' }
const chat = (n: number, at: string, contexts = [plan]): CoachChat => ({
  conversation_uuid: `conversation_${n}`, title: `Chat ${n}`, created_at: at, updated_at: at, message_count: 2 * n,
  latest: { role: 'assistant', text: `Answer ${n}` }, contexts,
})
const list: List = {
  rooms: [
    { context: plan, chat_count: 4, updated_at: '2026-11-30T10:00:00Z', latest: { role: 'assistant', text: 'You’re 6 of 14 steps in.' }, latest_title: 'Robotics line' },
    { context: portfolio, chat_count: 1, updated_at: '2026-11-28T10:00:00Z', latest: { role: 'user', text: 'What should I add?' }, latest_title: 'About me' },
  ],
  unfiled: [chat(9, '2026-11-30T11:00:00Z', [])],
}

describe('CN-21 Coach lists rooms by context, newest first, then Unfiled chats', () => {
  test('rooms come first, in the order the API gave (newest first), then Unfiled chats', () => {
    const html = renderToStaticMarkup(<CoachRoomsList list={list} filter="all" onFilter={noop} onOpenRoom={noop} onOpenChat={noop} />)
    const order = ['In your threads', 'Senior portfolio', 'My portfolio', 'Unfiled chats', 'Chat 9'].map((text) => html.indexOf(text))
    expect(order.every((index) => index >= 0)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
    expect(html).toContain('4 chats with Coach')
    expect(html).toContain('Coach: You’re 6 of 14 steps in.')
    expect(html).toContain('You: What should I add?')
    expect(html).toContain('Not in a thread yet')
  })

  test('it narrows to Unfiled or one kind of context', () => {
    expect(coachListRows(list, 'unfiled')).toEqual({ rooms: [], unfiled: list.unfiled })
    expect(coachListRows(list, 'portfolio').rooms.map((room) => room.context.key)).toEqual(['portfolio'])
    expect(coachListRows(list, 'portfolio').unfiled).toEqual([])
    expect(coachListRows(list, 'group')).toEqual({ rooms: [], unfiled: [] })
  })
})

describe('CN-71 Each context has a Coach room holding many chats; a new chat is one step', () => {
  test('the room shows every chat, oldest to newest, each one step from opening', () => {
    const html = renderToStaticMarkup(<CoachRoomView room={{ context: plan, chats: [chat(2, '2026-11-30T10:00:00Z'), chat(1, '2026-11-20T10:00:00Z')] }} onOpenChat={noop} />)
    expect(html.indexOf('Chat 1')).toBeLessThan(html.indexOf('Chat 2'))
    expect(html.match(/Open chat/g)?.length).toBe(2)
    expect(html).toContain('Only you see them')
    expect(roomTimeline([chat(1, '2026-11-20T10:00:00Z'), chat(2, '2026-11-20T12:00:00Z')]).map((item) => Boolean(item.day))).toEqual([true, false])
  })

  test('an empty room still says what it is for', () => {
    const html = renderToStaticMarkup(<CoachRoomView room={{ context: portfolio, chats: [] }} onOpenChat={noop} />)
    expect(html).toContain('No chats with Coach about My portfolio yet')
  })

  test('the composer in a room asks for a new chat about its context', () => {
    expect(newChatPlaceholder(plan)).toBe('Start a new chat about this plan')
    expect(newChatPlaceholder(portfolio)).toBe('Start a new chat about your portfolio')
  })
})

describe('CN-72 The open chat takes the step’s place; all of the context’s chats are one step away', () => {
  test('with a chat open, the bar names it with a way back to all chats', () => {
    const html = renderToStaticMarkup(<CoachRoomBar context={plan} chatTitle="What’s left?" onAllChats={noop} />)
    expect(html).toContain('What’s left?')
    expect(html).toContain('aria-label="All chats about Senior portfolio"')
  })

  test('with no chat open, the bar shows all chats and how many', () => {
    const html = renderToStaticMarkup(<CoachRoomBar context={plan} chatCount={4} onAllChats={noop} />)
    expect(html).toContain('All chats')
    expect(html).toContain('>4<')
  })
})

describe('CN-73 A chat can be tagged with several contexts; untagged is Unfiled', () => {
  test('turning a tag on adds it beside the others, turning it off removes only it', () => {
    expect(toggledTags([], 'portfolio')).toEqual(['portfolio'])
    expect(toggledTags(['portfolio'], 'plan:goal_1')).toEqual(['portfolio', 'plan:goal_1'])
    expect(toggledTags(['portfolio', 'plan:goal_1'], 'portfolio')).toEqual(['plan:goal_1'])
  })

  test('a chat with no tags shows in Unfiled, a tagged one in each of its rooms', () => {
    const tagged = coachListRows({ rooms: list.rooms, unfiled: [] }, 'all')
    expect(tagged.unfiled).toEqual([])
    expect(coachListRows(list, 'all').unfiled.map((item) => item.contexts.length)).toEqual([0])
  })
})

describe('CN-75 A chat started from a plan, a step, the portfolio or an organization starts tagged with it', () => {
  test('a chat started from a plan’s step (or a Coach note on the plan) starts from the plan', () => {
    expect(planContext('goal_1')).toBe('plan:goal_1')
    expect(newChatStart(null, null, planContext('goal_1'))).toBe('plan:goal_1')
    expect(newChatStart(null, null, 'portfolio')).toBe('portfolio')
  })

  test('a chat started from Coach’s home starts Unfiled', () => {
    expect(newChatStart(null, null, null)).toBe(undefined)
  })

  test('only a new chat starts from a context: an open chat keeps its tags, and a room’s chat takes the room’s tag', () => {
    expect(newChatStart('conversation_1', null, planContext('goal_1'))).toBe(undefined)
    expect(newChatStart(null, 'portfolio', planContext('goal_1'))).toBe(undefined)
  })

  test('the first message of a new chat tells the API where it was started, and later messages don’t', async () => {
    const bodies: any[] = []
    const realFetch = globalThis.fetch
    globalThis.fetch = (async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)))
      return new Response(JSON.stringify({ conversation_uuid: 'conversation_1', title: 't' }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }) as typeof fetch
    try {
      await askHubAdvisor(7, [{ role: 'user', content: 'Help me with this step' }], 'token', [], undefined, [], undefined, undefined, undefined, [], 'plan:goal_1')
      await askHubAdvisor(7, [{ role: 'user', content: 'And then?' }], 'token', [], 'conversation_1', [], undefined, undefined, undefined, [], 'plan:goal_1')
      await recordHubSearch(7, 'jobs at the pool', 'token', { startedFrom: 'plan:goal_1' })
      await askHubAdvisor(7, [{ role: 'user', content: 'What is a FAFSA?' }], 'token')
    } finally {
      globalThis.fetch = realFetch
    }
    expect(bodies.map((body) => body.started_from)).toEqual(['plan:goal_1', undefined, 'plan:goal_1', undefined])
  })
})
