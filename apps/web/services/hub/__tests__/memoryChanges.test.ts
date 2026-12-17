import assert from 'node:assert/strict'
import test from 'node:test'

import { pollMemoryChanges } from '../memoryChangesPoll.ts'

const memory = { memory_uuid: 'm1', category: 'background', content: 'Works weekends at Pizza Palace' }
const noWait = { wait: async () => {} }

test('C-10: asks again while the extraction is pending, then shows what was saved', async () => {
  const answers = [{ pending: true, memory_changes: [] }, { pending: false, memory_changes: [memory] }]
  let asked = 0
  const shown: unknown[] = []
  await pollMemoryChanges(async () => { asked += 1; return answers.shift() ?? null }, (memories) => shown.push(memories), noWait)
  assert.equal(asked, 2)
  assert.deepEqual(shown, [[memory]])
})

test('C-10: stops quietly when nothing was saved, after a few tries, or when the server refuses', async () => {
  let calls = 0
  const shown: unknown[] = []
  await pollMemoryChanges(async () => { calls += 1; return { pending: true, memory_changes: [] } }, (memories) => shown.push(memories), { tries: 3, ...noWait })
  assert.equal(calls, 3)
  await pollMemoryChanges(async () => ({ pending: false, memory_changes: [] }), (memories) => shown.push(memories), noWait)
  await pollMemoryChanges(async () => null, (memories) => shown.push(memories), noWait)
  await pollMemoryChanges(async () => { throw new Error('offline') }, (memories) => shown.push(memories), noWait)
  assert.deepEqual(shown, [])
})
