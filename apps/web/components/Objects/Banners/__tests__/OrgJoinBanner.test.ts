import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'

const read = (path: string) => readFileSync(new URL(`../../../../${path}`, import.meta.url), 'utf8')

// DEV-258, DEV-261: the guest banner is fixed at the top of the screen, so the page has to make room for it.
describe('guest banner leaves headers uncovered', () => {
  test('the banner pushes the page down by its height and publishes that height while it shows', () => {
    const banner = read('components/Objects/Banners/OrgJoinBanner.tsx')
    expect(banner).toContain('org-join-banner-spacer')
    expect(banner).toContain("JOIN_BANNER_VAR = '--join-banner-h'")
    expect(banner).toContain('root.style.removeProperty(JOIN_BANNER_VAR)')
  })

  test('Connect, where plan and team threads open full height, is shorter by the banner', () => {
    expect(read('components/Connect/ConnectView.tsx').match(/var\(--join-banner-h,0px\)/g)?.length).toBe(2)
  })

  test('sticky headers sit below the banner', () => {
    for (const file of ['components/Objects/StyledElements/Headers/TabbedPageHeader.tsx', 'components/Objects/StyledElements/Headers/ContentPageHeader.tsx', 'components/LifePlan/ContextBar.tsx']) {
      const source = read(file)
      expect(source).not.toContain('top-[var(--test-persona-bar-h,0px)]')
      expect(source).toContain('var(--join-banner-h,0px)')
    }
  })
})
