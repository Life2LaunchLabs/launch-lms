'use client'

import { useEffect, useRef, useState } from 'react'
import type { ThreadEntry } from '@services/coach/activityThread'

/** How fast Coach's lines type out: characters a tick, and the tick. About 190 characters a second, so it reads quick. */
export const TYPE_CHARS = 3
export const TYPE_TICK = 16
/** The pause after a line before what comes next (the next line, or the card popping in). */
export const AFTER_LINE = 140

/**
 * Where a new turn starts, to bring to the top of the thread (Henry, 2026-12-08): the first thing said in it (what
 * the learner said, or Coach's first new line), else the first new item.
 */
export function anchorOf(thread: ThreadEntry[], from: number): string | undefined {
  const added = thread.slice(Math.max(0, from))
  return (added.find((item) => item.kind === 'learner' || item.kind === 'coach') || added[0])?.id
}

/**
 * New items come into the thread one at a time, so it feels like texting (Henry, 2026-12-08): Coach's lines type out
 * quickly, and a card pops in once the line before it is done. What was there on arrival shows at once, and so does
 * everything when the learner asks for less motion.
 */
export function useThreadReveal(thread: ThreadEntry[]) {
  const [shown, setShown] = useState(thread.length)
  const [chars, setChars] = useState(0)
  const first = useRef(thread.length)
  const still = useRef(false)
  useEffect(() => { still.current = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches }, [])
  useEffect(() => {
    if (shown >= thread.length) return
    const item = thread[shown]
    const step = () => { setShown((count) => count + 1); setChars(0) }
    const wait = still.current || item.kind === 'learner' ? 0 : item.kind !== 'coach' ? 60 : chars >= item.text.length ? AFTER_LINE : TYPE_TICK
    const timer = setTimeout(item.kind === 'coach' && !still.current && chars < item.text.length
      ? () => setChars((count) => Math.min(item.text.length, count + TYPE_CHARS)) : step, wait)
    return () => clearTimeout(timer)
  }, [shown, chars, thread])
  const next = thread[shown]
  return {
    /** How many items are fully in. */
    shown: Math.min(shown, thread.length),
    /** Coach's line being typed, so far. */
    typing: next?.kind === 'coach' ? { id: next.id, text: next.text.slice(0, chars), full: next.text } : null,
    /** Still bringing things in: hold back what comes after the turn (chips, Tell me more). */
    revealing: shown < thread.length,
    /** Items there on arrival don't pop in. */
    isNew: (position: number) => position >= first.current,
  }
}

/**
 * Bring the start of a turn to the top of the thread, with room under it (Henry, 2026-12-08): the space after the
 * last item grows so the anchor can scroll all the way up while Coach is still typing below it.
 */
export function useTurnAnchor(anchor: string | undefined, revealed: number, typed: number) {
  const box = useRef<HTMLDivElement>(null)
  const end = useRef<HTMLDivElement>(null)
  const room = useRef<HTMLDivElement>(null)
  const scrolled = useRef<string | undefined>(undefined)
  useEffect(() => {
    const scroller = box.current, bottom = end.current, spacer = room.current
    if (!scroller || !bottom || !spacer) return
    const target = anchor ? scroller.querySelector<HTMLElement>(`[data-thread-item="${anchor}"]`) : null
    if (!target) { spacer.style.height = '0px'; if (!anchor) scroller.scrollTop = scroller.scrollHeight; return }
    const gap = 12
    spacer.style.height = `${Math.max(0, scroller.clientHeight - (bottom.offsetTop - target.offsetTop) - gap * 2)}px`
    if (scrolled.current !== anchor) {
      scrolled.current = anchor
      scroller.scrollTo({ top: target.offsetTop - gap, behavior: 'smooth' })
    }
  }, [anchor, revealed, typed])
  return { box, end, room }
}
