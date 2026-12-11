// Screen flicker fix: tests named after the rules they prove.
import { describe, expect, test } from 'bun:test'
import { slideHeight, slideStep } from '../Rail'

describe('a split sliding between options', () => {
  test('mid-slide it keeps the taller height of the two options in view, so the page below holds still', () => {
    const heights = [300, 500, 200]
    expect([0.1, 0.4, 0.8, 0.95].map((p) => slideHeight(heights, p))).toEqual([500, 500, 500, 500])
    expect([1.2, 1.7].map((p) => slideHeight(heights, p))).toEqual([500, 500])
  })
  test('at rest it is the shown option\'s height', () => {
    expect([0, 1, 2].map((p) => slideHeight([300, 500, 200], p))).toEqual([300, 500, 200])
    expect(slideHeight([300, 500], 0.9995)).toBe(500)
    expect(slideHeight([], 0)).toBe(undefined)
  })
})

describe('a swipe redraws only in steps', () => {
  test('any point between two options is the same step, so scrolling does not redraw the map on every frame', () => {
    expect([1.05, 1.3, 1.5, 1.94].map(slideStep)).toEqual([1.5, 1.5, 1.5, 1.5])
    expect([0, 1, 2, 1.0004].map(slideStep)).toEqual([0, 1, 2, 1])
  })
})
