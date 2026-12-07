import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { OWN_BUBBLE_TAG_SHADE, OWN_BUBBLE_TAGS } from '@components/Connect/workspace/tags'

// Tailwind v4's blue-600 (your bubble, light theme) and blue-500 (dark theme), as sRGB.
const BUBBLES = { light: [0x15, 0x5d, 0xfc], dark: [0x2b, 0x7f, 0xff] } as const

const luminance = (rgb: readonly number[]) => {
  const [r, g, b] = rgb.map((value) => { const c = value / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrastWithWhite = (rgb: readonly number[]) => 1.05 / (luminance(rgb) + 0.05)
const shaded = (rgb: readonly number[], alpha: number) => rgb.map((value) => value * (1 - alpha))

describe('DEV-339 mention chips meet WCAG AA contrast on your own blue bubble, light and dark', () => {
  test('the pill darkens the bubble by the shade the contrast is checked at', () => {
    expect(OWN_BUBBLE_TAGS).toContain(`[&_[data-person-tag]]:bg-black/${Math.round(OWN_BUBBLE_TAG_SHADE * 100)}`)
    expect(OWN_BUBBLE_TAGS).toContain('[&_[data-person-tag]]:text-white')
  })

  for (const [theme, bubble] of Object.entries(BUBBLES)) {
    test(`a white name on the pill reads at 4.5:1 or better in the ${theme} theme`, () => {
      const ratio = contrastWithWhite(shaded(bubble, OWN_BUBBLE_TAG_SHADE))
      expect(ratio >= 4.5 ? 'AA' : `${ratio.toFixed(2)}:1`).toBe('AA')
    })
  }

  test('every blue "mine" bubble that shows message text puts the pill on it', () => {
    for (const file of ['Threads/plan/PlanThread.tsx', 'Connect/inbox/InboxThread.tsx']) {
      const source = readFileSync(join(process.cwd(), 'components', file), 'utf8')
      expect(source).toContain("cn('bg-blue-600 text-white dark:bg-blue-500', OWN_BUBBLE_TAGS)")
      expect(source).not.toContain('[&_[data-person-tag]]:bg-white')
    }
  })
})
