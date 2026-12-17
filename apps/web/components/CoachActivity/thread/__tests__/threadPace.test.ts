import { describe, expect, test } from 'bun:test'
import { AFTER_LINE, THINK_MS, carriedChars, nextStop, thinkLeft, wordDelay } from '../threadPace'

const LINE = 'Nice pick. Music shows up in lots of jobs, not just on stage.'

/** The steps a line takes onto the screen: [wait, shown so far], as the thread hook takes them. */
function steps(arrivals: string[]): [number, string][] {
  const out: [number, string][] = []
  let chars = 0
  for (let at = 0; at < arrivals.length; at += 1) {
    const text = arrivals[at]
    const complete = at === arrivals.length - 1
    for (let stop = nextStop(text, chars, complete); stop > chars; stop = nextStop(text, chars, complete)) {
      out.push([chars ? wordDelay(text, chars) : 0, text.slice(0, stop)])
      chars = stop
    }
  }
  return out
}

describe('DEV-380 R1 Coach’s written lines come in as they’re written', () => {
  test('a word still being written never shows cut off', () => {
    expect(nextStop('Nice pi', 0, false)).toBe(5)
    expect(nextStop('Nice pi', 5, false)).toBe(5)
    expect(nextStop('Nice pick', 5, true)).toBe(9)
  })
})

describe('DEV-380 R2 a scripted line comes in exactly like a written one', () => {
  test('the same words at the same moments, however the written one arrived', () => {
    const scripted = steps([LINE])
    const streamedFast = steps([LINE.slice(0, 7), LINE.slice(0, 30), LINE])
    const streamedByChar = steps(Array.from(LINE, (_, index) => LINE.slice(0, index + 1)))
    expect(streamedFast).toEqual(scripted)
    expect(streamedByChar).toEqual(scripted)
    expect(scripted.length).toBe(LINE.split(' ').length)
  })

  test('word by word, at a reading pace, a little longer for a longer word', () => {
    expect(wordDelay("a cat", 1) < wordDelay("a remarkable", 1)).toBe(true)
    const total = steps([LINE]).reduce((sum, [wait]) => sum + wait, 0)
    expect(total > 500 && total < 1200).toBe(true)
  })

  test('the line Coach kept carries on from the streamed words already on screen', () => {
    expect(carriedChars(LINE, 'Nice pick. Music')).toBe(16)
    expect(carriedChars('I couldn’t put that on the card.', 'Nice pick')).toBe(0)
    expect(AFTER_LINE > 0).toBe(true)
  })
})

describe('DEV-380 R3 Coach looks like it’s working before every turn’s first words', () => {
  test('the same least wait for every turn, counted from when the learner acted', () => {
    expect(thinkLeft(1000, 1000)).toBe(THINK_MS)
    expect(thinkLeft(1000, 1000 + THINK_MS - 100)).toBe(100)
    expect(thinkLeft(1000, 1000 + THINK_MS + 2000)).toBe(0)  // a model that took longer has already shown the wait
    expect(thinkLeft(null, 5000)).toBe(0)  // a thread opened again shows what's there at once
  })
})
