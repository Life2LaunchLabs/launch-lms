import type { Dispatch } from 'react'
import { errorHandling } from '@services/utils/ts/requests'
import { readReplyStream, type HubReplyEvent } from './replyStreamRead'

export type { HubReplyEvent }

/**
 * The streamed turn, or the whole reply as today (R4) when the stream route can't be reached at all, so
 * nothing was sent: a network failure, a proxy that refuses it, or a server without the route.
 */
export async function streamedReply<T>(streamUrl: string, init: RequestInit, onEvent: Dispatch<HubReplyEvent>, whole: () => Promise<T>): Promise<T> {
  let response: Response
  try {
    response = await fetch(streamUrl, init)
  } catch (error) {
    if ((error as Error)?.name === 'AbortError') throw error
    return whole()
  }
  const streams = response.ok && response.body && (response.headers.get('content-type') || '').includes('ndjson')
  if (!streams) return [404, 405, 502, 503, 504].includes(response.status) || response.ok ? whole() : errorHandling(response)
  return readReplyStream<T>(response, onEvent, (status, detail) => errorHandling(new Response(JSON.stringify({ detail }), { status })))
}
