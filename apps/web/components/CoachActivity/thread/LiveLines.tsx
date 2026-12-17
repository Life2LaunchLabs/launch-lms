'use client'

import { useCallback, useMemo, useState, type Dispatch } from 'react'
import { CoachLine, REPLY_EMOTES, type CoachEmote } from '@components/Hub/library'
import type { ThreadEvent } from '@services/coach/activityThread'

const PENDING = 'pending'

/**
 * A turn while it's on its way (DEV-380): what the learner just said, shown at once, and the lines Coach is writing,
 * as streamed (`line` starts one, `text` and `delta` write it), with the face its turn picked.
 */
export function useLiveLines() {
  const [lines, setLines] = useState<string[]>([])
  const [pending, setPending] = useState('')
  const [face, setFace] = useState<CoachEmote | null>(null)
  const onEvent = useCallback<Dispatch<ThreadEvent>>((event) => {
    if (event.type === 'line') setLines((current) => [...current, ''])
    else if (event.type === 'text' || event.type === 'delta') {
      setLines((current) => {
        const all = current.length ? [...current] : ['']
        all[all.length - 1] = event.type === 'text' ? event.text : all[all.length - 1] + event.text
        return all
      })
    } else if (event.type === 'face' && (REPLY_EMOTES as readonly string[]).includes(event.face)) setFace(event.face as CoachEmote)
  }, [])
  const start = useCallback((said: string) => { setLines([]); setFace(null); setPending(said) }, [])
  const stop = useCallback(() => { setLines([]); setFace(null); setPending('') }, [])
  // Only lines with words: a line Coach started but couldn't write leaves nothing on screen.
  const written = useMemo(() => lines.filter(Boolean), [lines])
  return { lines: written, pending, face, onEvent, start, stop, PENDING }
}

/** Coach working on a turn, before its first words: the same three dots for a scripted turn and a written one. */
export function CoachWorking({ label }: { label: string }) {
  return <div data-coach-working role="status">
    <CoachLine className="mr-10 w-fit text-[17px] leading-[23px]">
      <span className="inline-flex h-[23px] items-center gap-1" aria-hidden="true">
        <span className="size-2 animate-pulse rounded-full bg-current opacity-60" />
        <span className="size-2 animate-pulse rounded-full bg-current opacity-60 [animation-delay:150ms]" />
        <span className="size-2 animate-pulse rounded-full bg-current opacity-60 [animation-delay:300ms]" />
      </span>
      <span className="sr-only">{label}</span>
    </CoachLine>
  </div>
}
