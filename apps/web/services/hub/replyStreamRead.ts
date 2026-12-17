/** CO-12: reading POST /hub/advisor/stream. No path aliases, so node:test can load it. */
import type { Dispatch } from 'react'

/**
 * Coach's reply as it's written (CO-12). POST /hub/advisor/stream answers with one JSON event per line:
 * `status` (what Coach is doing), `face`, `text` (replaces the words shown), `delta` (adds to them), then
 * one `final` carrying what POST /hub/advisor returns, or one `error` with that route's status and detail.
 */
export type HubReplyEvent =
  | { type: 'status'; text: string }
  | { type: 'line' }  // a coach activity turn starts a line of its own (DEV-380)
  | { type: 'face'; face: string }
  | { type: 'text'; text: string }
  | { type: 'delta'; text: string }

type StreamLine = HubReplyEvent | { type: 'final'; reply: unknown } | { type: 'error'; status: number; detail: unknown }

/** Reads the stream, handing each event on, and returns the final reply; an error event goes to `failed`, which throws as the plain route would. */
// eslint-disable-next-line no-unused-vars
export async function readReplyStream<T>(response: Response, onEvent: Dispatch<HubReplyEvent>, failed: (status: number, detail: unknown) => Promise<T>): Promise<T> {
  const reader = response.body!.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  const handle = async (line: string): Promise<{ done: true; reply: T } | null> => {
    if (!line.trim()) return null
    let event: StreamLine
    try { event = JSON.parse(line) as StreamLine } catch { return null }  // a line cut off mid-way: the stream ended early
    if (event.type === 'final') return { done: true, reply: event.reply as T }
    if (event.type === 'error') return { done: true, reply: await failed(event.status, event.detail) }
    onEvent(event)
    return null
  }
  for (;;) {
    const { value, done } = await reader.read()
    buffer += decoder.decode(value, { stream: !done })
    const lines = buffer.split('\n')
    buffer = done ? '' : lines.pop() || ''
    for (const line of lines) {
      const ended = await handle(line)
      if (ended) { void reader.cancel().catch(() => {}); return ended.reply }
    }
    if (done) break
  }
  const error: Error & { status?: number } = new Error('Coach’s reply was cut off. Please try again.')
  error.status = 502
  throw error
}
