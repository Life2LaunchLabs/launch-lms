import { afterEach, describe, expect, test } from 'bun:test'
import { followMemoryChanges } from '../memoryChanges'

const realFetch = globalThis.fetch
afterEach(() => { globalThis.fetch = realFetch })

const memory = { memory_uuid: 'm1', category: 'background', content: 'Works weekends at Pizza Palace', version: 1, relationship: 'created', editable: true }

describe('C-10 memories saved after the reply reach the learner message', () => {
  test('asks again while the extraction is pending, then shows what was saved', async () => {
    const answers = [{ pending: true, memory_changes: [] }, { pending: false, memory_changes: [memory] }]
    const asked: string[] = []
    globalThis.fetch = (async (url: string) => { asked.push(String(url)); return new Response(JSON.stringify(answers.shift())) }) as any
    const shown: unknown[] = []
    await followMemoryChanges(7, 'm_user', 'token', (memories) => shown.push(memories), { wait: async () => {} })
    expect(asked).toHaveLength(2)
    expect(asked[0]).toContain('hub/messages/m_user/memory-changes?org_id=7')
    expect(shown).toEqual([[memory]])
  })

  test('stops quietly when nothing was saved, or after a few tries', async () => {
    let calls = 0
    globalThis.fetch = (async () => { calls += 1; return new Response(JSON.stringify({ pending: true, memory_changes: [] })) }) as any
    const shown: unknown[] = []
    await followMemoryChanges(7, 'm_user', 'token', (memories) => shown.push(memories), { tries: 3, wait: async () => {} })
    expect(calls).toBe(3)
    expect(shown).toEqual([])
  })
})
