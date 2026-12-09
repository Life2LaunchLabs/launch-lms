// Launch look (DEV-351): tests named after the rules they prove.
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { BANNERS, DEFAULT_LOOK, LAUNCH_BANNERS, LOOKS, LOOK_BOOT, SIGNED_OUT_PATH, bannerCss } from '../looks'
import { accountLook } from '../LookSync'
import { lookOf } from '../../Pages/Portfolio/v2/stack/model'
import { PLAN_PALETTES, planPalette } from '../../Goals/planColors'
import { phaseColorway } from '../../Goals/phases/PhaseScene'

const css = readFileSync(join(process.cwd(), 'styles/looks.css'), 'utf8')

/** Runs the boot script against a fake page, as the browser does before it paints. */
function boot(path: string, stored: Record<string, string> = {}) {
  const dataset: Record<string, string> = {}
  const style = new Map<string, string>()
  const documentElement = { dataset, style: { setProperty: (key: string, value: string) => style.set(key, value) } }
  new Function('document', 'localStorage', 'location', LOOK_BOOT)({ documentElement }, { getItem: (key: string) => stored[key] ?? null }, { pathname: path })
  return { look: dataset.look, accent: 'accent' in dataset }
}

describe('Launch is the look for new accounts and signed-out pages', () => {
  test('a browser that has worn no look starts in Launch', () => {
    expect(DEFAULT_LOOK).toBe('launch')
    expect(boot('/plans').look).toBe('launch')
  })
  test('the signed-out pages wear Launch whatever this browser last wore, accent and all', () => {
    const stored = { 'launch-look': 'gallery', 'launch-accent': JSON.stringify({ '--accent-h': '10', '--accent-hex': '#ff0000' }) }
    for (const path of ['/auth/login', '/auth/signup', '/auth/start', '/welcome', '/orgs/school/first-phase', '/orgs/school/joined', '/privacy']) {
      expect(boot(path, stored)).toEqual({ look: 'launch', accent: false })
    }
    expect(boot('/plans', stored)).toEqual({ look: 'gallery', accent: true })
  })
  test('learner pages are not taken for signed-out pages', () => {
    for (const path of ['/plans', '/orgs/school/plans', '/portfolio', '/start', '/user/maya']) expect(SIGNED_OUT_PATH.test(path)).toBe(false)
  })
})

describe('existing accounts keep their look and can pick Launch', () => {
  test('Launch is the first choice in the look picker', () => {
    expect(LOOKS[0].id).toBe('launch')
    expect(LOOKS.map((look) => look.id)).toEqual(['launch', 'playful', 'professional', 'gallery', 'volt', 'arcade'])
  })
  test('the account look saved for accounts made before Launch is worn, not Launch', () => {
    expect(accountLook({ details: { look: { look: 'playful', accent: null } } })).toEqual({ look: 'playful', accent: null })
    expect(accountLook({ details: {} })).toBe(null)
    expect(accountLook({ details: { look: { look: 'neon' } } })).toBe(null)
    expect(lookOf({ header: 'left', sections: 'grid', look: null, look_default: 'playful' })).toBe('playful')
    expect(lookOf({ header: 'left', sections: 'grid', look: 'volt', look_default: 'playful' })).toBe('volt')
    expect(lookOf({ header: 'left', sections: 'grid' })).toBe('launch')
  })
})

describe('Launch dark and light match the token values', () => {
  const block = (selector: string) => css.slice(css.indexOf(selector), css.indexOf('}', css.indexOf(selector)))
  test('light: grey-white page, white cards, navy text, salmon primary, blue ring and links', () => {
    const light = block("[data-look='launch'],\n[data-look='launch'] [data-org-theme] {")
    for (const line of ['--background: 230 37% 97%', '--card: 0 0% 100%', '--foreground: 235 63% 11%', '--primary: 3 88% 60%', '--ring: 210 100% 41%', '--shell: 228 29% 93%', '--good: 155 72% 31%', '--late: 18 78% 47%', '--ask: 266 90% 59%', '--destructive: 345 79% 49%', '--org-primary-color: #f3493f']) expect(light).toContain(line)
  })
  test('dark: navy page, cards a step up, near-white text, salmon primary', () => {
    const dark = block(".dark[data-look='launch'],\n.dark[data-look='launch'] [data-org-theme] {")
    for (const line of ['--background: 235 63% 11%', '--card: 235 34% 14%', '--foreground: 0 0% 98%', '--muted-foreground: 240 3% 62%', '--primary: 3 88% 60%', '--ring: 210 100% 41%']) expect(dark).toContain(line)
  })
  test('no raised bottom edge on cards or buttons, pill buttons, Poppins', () => {
    expect(css).toContain("[data-look='launch'] :is([data-variant='brand'], [data-variant='surface'], [data-variant='plan']) { border-radius: 999px; box-shadow: none;")
    expect(css).toContain("[data-look='launch'] [data-ui-card] { border-width: 1px; border-radius: 24px; }")
    expect(css).toContain("html[data-look='launch'] body")
  })
})

describe('banners and pictures use the Launch recipe', () => {
  test('the picker offers the six Launch colorways, each a gradient with grain and a halftone shape', () => {
    expect(LAUNCH_BANNERS.map((item) => item.id)).toEqual(['blue', 'explore', 'build', 'care', 'create', 'sunrise'])
    expect(BANNERS.map((item) => item.id)).toEqual(['look', 'blue', 'explore', 'build', 'care', 'create', 'sunrise'])
    for (const item of LAUNCH_BANNERS) {
      expect(item.css).toContain('/images/launch/grain.webp')
      expect(item.css).toContain('/images/launch/halftone-blob.webp')
      expect(item.css).toContain(`${item.from}, ${item.to}`)
    }
  })
  test('a banner picked before Launch still draws', () => {
    expect(bannerCss('stripes')).toContain('repeating-linear-gradient')
    expect(bannerCss('look')).toBe(undefined)
  })
  test('phase covers are a Launch colorway, never a drawn scene', () => {
    expect(phaseColorway('school').id).toBe('blue')
    expect(phaseColorway('work').id).toBe('build')
    expect(phaseColorway(undefined).css).toContain('/images/launch/grain.webp')
  })
})

describe('plan colors map to Explore, Build, Care and Create', () => {
  test('the colors offered are the brand colorways and brand blue', () => {
    expect(PLAN_PALETTES.map((item) => item.label)).toEqual(['Explore', 'Build', 'Care', 'Create', 'Blue'])
    expect(PLAN_PALETTES.map((item) => item.face)).toEqual(['#8A38F5', '#1FAF73', '#D149AF', '#1BA6C4', '#0067D0'])
  })
  test('every stored color still resolves to a colorway', () => {
    expect(planPalette('violet').label).toBe('Explore')
    expect(planPalette('lime').label).toBe('Build')
    expect(planPalette('amber').label).toBe('Care')
    expect(planPalette('sky').label).toBe('Create')
    expect(planPalette('#4C8DFF').label).toBe('Blue')
    expect(planPalette('#7c3aed').label).toBe('Explore')
  })
})

describe('no learner screen reads the org theme color', () => {
  test('every look sets the org color itself, and only the admin side puts the org color back', () => {
    for (const look of LOOKS) expect(new RegExp(`\\[data-look='${look.id}'\\] \\[data-org-theme\\] \\{[^}]*--org-primary-color:`).test(css)).toBe(true)
    expect(css).toContain('html[data-org-colors] [data-org-theme][data-org-theme][data-org-theme] {\n  --org-primary-color: var(--org-primary-color-light);')
  })
})
