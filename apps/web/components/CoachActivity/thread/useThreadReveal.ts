'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ThreadEntry } from '@services/coach/activityThread'
import { AFTER_LINE, carriedChars, nextStop, thinkLeft, wordDelay } from './threadPace'

/**
 * Where a new turn starts, to bring to the top of the thread (Henry, 2026-12-08): the first thing said in it (what
 * the learner said, or Coach's first new line), else the first new item.
 */
export function anchorOf(thread: ThreadEntry[], from: number): string | undefined {
  const added = thread.slice(Math.max(0, from))
  return (added.find((item) => item.kind === 'learner' || item.kind === 'coach') || added[0])?.id
}

// Before paint, so the streamed words and the line they land as never flicker between them.
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect

/**
 * New items come into the thread one at a time, so it feels like texting (Henry, 2026-12-08), and every Coach line
 * comes in at one pace whether the builder wrote it or Coach is writing it now (DEV-380): after the turn's short
 * wait, word by word. `live` holds the lines Coach is writing, as streamed; when the finished turn lands, its line
 * carries on from the words already shown. What was there on arrival shows at once, and so does everything when the
 * learner asks for less motion.
 */
export function useThreadReveal(thread: ThreadEntry[], live: string[] = [], waiting = false) {
  const [shown, setShown] = useState(thread.length)
  const [chars, setChars] = useState(0)
  const [liveAt, setLiveAt] = useState(0)
  const [thinking, setThinking] = useState(false)
  const first = useRef(thread.length)
  // Less motion asked for: everything shows at once.
  const [still] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  const turnStart = useRef<number | null>(null)  // when the learner acted, until the turn's first words show
  const carried = useRef<string[]>([])  // the streamed lines as far as they're shown, for the lines the turn lands with
  const carriedFor = useRef<string | null>(null)
  // Read live lines through a ref: a new word arriving mustn't restart the wait for the word being shown.
  const liveNow = useRef(live)
  useBeforePaint(() => { liveNow.current = live }, [live])
  const writing = shown >= thread.length && liveAt < live.length
  const more = writing && (nextStop(live[liveAt], chars, liveAt < live.length - 1) > chars || liveAt < live.length - 1)
  useEffect(() => { if (waiting) { turnStart.current = Date.now(); carried.current = [] } }, [waiting])
  useBeforePaint(() => {
    const later = (wait: number, run: () => void) => {
      if (!wait) { run(); return undefined }
      const timer = setTimeout(run, wait)
      return () => clearTimeout(timer)
    }
    // Before a turn's first words: Coach is working, for at least the same short while every turn.
    const hold = () => {
      const left = thinkLeft(turnStart.current, Date.now())
      if (!left) { turnStart.current = null; setThinking(false); return null }
      setThinking(true)
      return later(left, () => { turnStart.current = null; setThinking(false) })
    }
    if (still) { if (shown < thread.length) setShown(thread.length); turnStart.current = null; return }
    if (shown < thread.length) {
      const item = thread[shown]
      const step = () => { setShown((count) => count + 1); setChars(0) }
      if (item.kind !== 'coach') return later(item.kind === 'learner' ? 0 : 60, step)
      if (chars === 0) {
        if (carriedFor.current !== item.id) {
          carriedFor.current = item.id
          const carry = carriedChars(item.text, carried.current.shift())
          if (carry) { setChars(carry); return }
        }
        const holding = hold()
        if (holding) return holding
      }
      if (chars < item.text.length) return later(chars ? wordDelay(item.text, chars) : 0, () => setChars(nextStop(item.text, chars)))
      return later(AFTER_LINE, step)
    }
    const lines = liveNow.current
    if (!lines.length && liveAt) { setLiveAt(0); return }  // the turn landed: the next one's lines start over
    const line = lines[liveAt]
    if (!line) return
    if (chars === 0) { const holding = hold(); if (holding) return holding }
    const whole = liveAt < lines.length - 1  // a later line has started, so this one is written
    const stop = nextStop(line, chars, whole)
    if (stop > chars) return later(chars ? wordDelay(line, chars) : 0, () => { carried.current[liveAt] = line.slice(0, stop); setChars(stop) })
    if (whole) return later(AFTER_LINE, () => { setLiveAt((at) => at + 1); setChars(0) })
  }, [shown, chars, thread, liveAt, thinking, writing, more, still])
  const inThread = shown < thread.length
  const next = thread[shown]
  const line = live[liveAt]
  const typing = inThread
    ? next?.kind === 'coach' && (chars > 0 || still) ? { id: next.id, text: still ? next.text : next.text.slice(0, chars), full: next.text } : null
    : line && (chars > 0 || still) ? { id: `live-${liveAt}`, text: still ? line : line.slice(0, chars), full: line } : null
  return {
    /** How many items are fully in. */
    shown: Math.min(shown, thread.length),
    /** Coach's line coming in, so far. */
    typing,
    /** Lines Coach wrote this turn that are already in full, before the one coming in. */
    written: inThread ? [] : live.slice(0, still ? live.length : liveAt),
    /** Coach is working on the turn and no words show yet: the same for a scripted turn and a written one. */
    working: !typing && (thinking || waiting),
    /** Still bringing things in: hold back what comes after the turn (chips, Tell me more). */
    revealing: inThread || live.length > 0,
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
