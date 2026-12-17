/**
 * One pace for every Coach line in a coach activity (DEV-380): the builder's scripted lines and the lines Coach
 * writes as it goes come in word by word at the same speed, after the same short wait, so a learner can't tell
 * which is which (Henry, 2026-12-17).
 */

/** The least time Coach looks like it's working before a turn's first words, scripted or written. */
export const THINK_MS = 650
/** The pause after a line before what comes next (the next line, or a card popping in). */
export const AFTER_LINE = 140

/**
 * Where to show up to next: the end of the next word. While a line is still being written (`complete` false), a
 * word at the very end may be cut off mid-way, so it waits for what follows.
 */
export function nextStop(text: string, from: number, complete = true): number {
  const match = /^\s*\S+\s*/.exec(text.slice(from))
  if (!match) return complete ? text.length : from
  const end = from + match[0].length
  return !complete && end === text.length && !/\s$/.test(match[0]) ? from : end
}

/** How long the next word takes to come in, as a model writing: a little longer for a longer word. */
export function wordDelay(text: string, from: number): number {
  const word = /^\s*(\S*)/.exec(text.slice(from))?.[1] || ''
  return 34 + Math.min(word.length, 10) * 4
}

/** When the finished turn lands: how much of a thread line is already on screen, if it begins with the streamed words. */
export function carriedChars(line: string, typed: string | undefined): number {
  return typed && line.startsWith(typed) ? typed.length : 0
}

/** What's left of the turn's wait before its first words may show. */
export function thinkLeft(turnStart: number | null, now: number): number {
  return turnStart === null ? 0 : Math.max(0, THINK_MS - (now - turnStart))
}
