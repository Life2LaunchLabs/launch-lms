import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import HubMemoryItems, { forgetAsk } from '@components/Hub/conversation/HubMemoryItems'
import HubMemoryChangeCard, { correctedMemories } from '@components/Hub/conversation/HubMemoryChangeCard'
import type { HubMemory } from '@services/hub/advisor'

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const memory = (overrides: Partial<HubMemory> = {}): HubMemory => ({
  memory_uuid: 'memory_1', category: 'background', content: 'Works at the bike shop on Saturdays', version: 1, editable: true, ...overrides,
})

describe('CO-3 Coach memory', () => {
  test('CH-41 the account list groups what Coach remembers and offers Edit on each fact', () => {
    const html = renderToStaticMarkup(<HubMemoryItems grouped orgId={1} accessToken="t" onChange={() => {}} memories={[
      memory(), memory({ memory_uuid: 'memory_2', category: 'preference', content: 'Drawing and helping people' }),
    ]} />)
    expect(text(html)).toContain('About you Works at the bike shop on Saturdays Edit')
    expect(text(html)).toContain('What you’re into Drawing and helping people Edit')
    expect(html).toContain('aria-label="Edit “Works at the bike shop on Saturdays”"')
  })

  test('CH-41 a fact whose words are gone has nothing to edit', () => {
    const html = renderToStaticMarkup(<HubMemoryItems orgId={1} accessToken="t" onChange={() => {}} memories={[memory({ content: '', editable: false })]} />)
    expect(text(html)).not.toContain('Edit')
  })

  test('CH-42 forgetting asks once and says Coach only learns it again if told again', () => {
    const ask = forgetAsk('Works at the bike shop on Saturdays')
    expect(ask.title).toBe('Forget “Works at the bike shop on Saturdays”?')
    expect(ask.body).toBe('Coach won’t pick this up again from your older chats. If you tell Coach again later, it’ll remember.')
    expect([ask.action, ask.cancel]).toEqual(['Forget it', 'Keep it'])
  })

  test('CH-43 a correction shows the new fact, what it was, and Undo', () => {
    const changed = memory({ content: 'Works at the library on Saturdays', relationship: 'updated', previous_content: 'Works at the bike shop on Saturdays' })
    expect(correctedMemories([changed, memory({ relationship: 'created' }), memory({ relationship: 'deleted', content: '' })])).toEqual([changed])
    const html = text(renderToStaticMarkup(<HubMemoryChangeCard memory={changed} orgId={1} accessToken="t" />))
    expect(html).toContain('Updated in what Coach remembers Works at the library on Saturdays Was: Works at the bike shop on Saturdays Undo')
  })
})
