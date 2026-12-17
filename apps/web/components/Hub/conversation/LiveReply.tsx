'use client'

import { useCallback, useReducer, type Dispatch } from 'react'
import type { HubReplyEvent } from '@services/hub/advisorStream'
import { REPLY_EMOTES, type CoachEmote } from '../library/coachFaces'
import { AssistantResponse } from './HubMessageParts'

type Live = { text: string; face: CoachEmote | null }
type Action = HubReplyEvent | { type: 'reset' }

function reduce(state: Live, action: Action): Live {
  if (action.type === 'reset') return { text: '', face: null }
  if (action.type === 'text') return { ...state, text: action.text }
  if (action.type === 'delta') return { ...state, text: state.text + action.text }
  if (action.type === 'face' && (REPLY_EMOTES as readonly string[]).includes(action.face)) return { ...state, face: action.face as CoachEmote }
  return state
}

/**
 * Coach's reply while it's written (CO-12): the words so far and the face its tag picked. Status lines go to
 * `setNote`, the line under Coach's face that the chat already shows while Coach replies (R2).
 */
export function useLiveReply(setNote: Dispatch<string>) {
  const [live, dispatch] = useReducer(reduce, { text: '', face: null })
  const onEvent = useCallback<Dispatch<HubReplyEvent>>((event) => {
    if (event.type === 'status') setNote(event.text)
    else dispatch(event)
  }, [setNote])
  const reset = useCallback(() => dispatch({ type: 'reset' }), [])
  /** Coach's face: the reply's own once its words arrive (R3), else the face the chat picks. */
  const faceOr = (face: CoachEmote): CoachEmote => (live.text ? live.face || 'talk' : face)
  return { text: live.text, face: live.face, onEvent, reset, faceOr }
}

/** While Coach replies: the status line until the first words arrive (R2), then the words as they're written (R1). */
export default function LiveReply({ sending, note, text }: { sending: boolean; note: string; text: string }) {
  if (!sending) return null
  if (text) return <div aria-live="polite" aria-busy="true" data-live-reply><AssistantResponse content={text} /></div>
  return (
    <div className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
      <span className="inline-flex gap-1" aria-hidden="true">
        <span className="size-1.5 animate-pulse rounded-full bg-current" />
        <span className="size-1.5 animate-pulse rounded-full bg-current [animation-delay:150ms]" />
        <span className="size-1.5 animate-pulse rounded-full bg-current [animation-delay:300ms]" />
      </span>
      {note}
    </div>
  )
}
