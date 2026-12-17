import assert from 'node:assert/strict'
import test from 'node:test'

import { readReplyStream, type HubReplyEvent } from '../replyStreamRead.ts'

/** A response whose body arrives in the given chunks, split anywhere (even mid-line). */
function chunked(chunks: string[]): Response {
  const encoder = new TextEncoder()
  return new Response(new ReadableStream({ start(controller) { chunks.forEach((chunk) => controller.enqueue(encoder.encode(chunk))); controller.close() } }))
}

const lines = [
  { type: 'status', text: 'Reading your goal…' },
  { type: 'face', face: 'cheer' },
  { type: 'text', text: 'Nice' },
  { type: 'delta', text: ' work.' },
  { type: 'final', reply: { answer: 'Nice work.', emote: 'cheer', follow_ups: ['Show me'] } },
].map((line) => JSON.stringify(line) + '\n').join('')

const refuse = async (status: number, detail: unknown): Promise<never> => { throw Object.assign(new Error(String(detail)), { status }) }

test('CO-12 R1/R2: hands on the status, face and words as they arrive, then returns the final reply (R5)', async () => {
  const seen: HubReplyEvent[] = []
  const reply = await readReplyStream(chunked([lines.slice(0, 17), lines.slice(17, 60), lines.slice(60)]), (event) => seen.push(event), refuse)
  assert.deepEqual(seen.map((event) => event.type), ['status', 'face', 'text', 'delta'])
  assert.deepEqual(reply, { answer: 'Nice work.', emote: 'cheer', follow_ups: ['Show me'] })
})

test('CO-12: an error event fails as the plain route would, with its status and detail', async () => {
  const body = JSON.stringify({ type: 'status', text: 'Thinking…' }) + '\n' + JSON.stringify({ type: 'error', status: 404, detail: 'Conversation message not found' }) + '\n'
  await assert.rejects(readReplyStream(chunked([body]), () => {}, refuse), (error: Error & { status?: number }) => error.status === 404 && error.message === 'Conversation message not found')
})

test('CO-12: a stream cut off before its final reply says so', async () => {
  await assert.rejects(readReplyStream(chunked([lines.slice(0, 40)]), () => {}, refuse), (error: Error & { status?: number }) => error.status === 502)
})
