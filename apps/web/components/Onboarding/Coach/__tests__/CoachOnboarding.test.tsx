import { describe, expect, test } from 'bun:test'
import { landingPath } from '@components/Onboarding/Coach/CoachOnboarding'
import { lengthLabel, monthLabel, phaseValue, startMonths } from '@components/Onboarding/Coach/WelcomeCards'

describe('GS-1 Welcome lands on the new phase', () => {
  test('finishing lands on the phase page, with or without a plan (Henry, 2026-12-08)', () => {
    expect(landingPath('studio', { phase_id: 'p1' }, null)).toContain('/plans/phase/p1')
  })

  test('an invitation the learner came from still opens after onboarding; other addresses do not', () => {
    expect(landingPath('studio', { phase_id: 'p1' }, '/orgs/school/connect/invitation/abc')).toBe('/orgs/school/connect/invitation/abc')
    expect(landingPath('studio', { phase_id: 'p1' }, '//evil.example/invitation')).toContain('/plans/phase/p1')
    expect(landingPath('studio', { phase_id: 'p1' }, '/orgs/school')).toContain('/plans/phase/p1')
  })
})

describe('moment page rule: the keyboard never hides what Coach says', () => {
  const read = (file: string) => require('fs').readFileSync(require('path').join(__dirname, '..', '..', '..', file), 'utf8') as string
  const thread = read('CoachActivity/thread/CoachActivityThread.tsx')

  test('nothing is focused when the page opens, so the keyboard does not cover Coach on arrival', () => {
    expect(thread).not.toContain('autoFocus')
    expect(read('Onboarding/Coach/CoachOnboarding.tsx')).not.toContain('autoFocus')
  })

  test('with the keyboard up, the thread fits the visible area above it', () => {
    expect(thread).toContain('useOnScreenKeyboard(typing)')
    expect(thread).toContain('onTyping={setTyping}')
  })
})

describe('GS-1 Welcome phase card: nothing about the phase is assumed', () => {
  test('the phase is kept as shown, with the learner’s changes', () => {
    expect(phaseValue(' Junior year ', '2026-08', 10, 'learning', 'high')).toEqual({ title: 'Junior year', starts: '2026-08', months: 10, activity: { kind: 'learning', level: 'high' } })
    expect(phaseValue('Working', '2026-12', 12, 'working', 'high').activity).toEqual({ kind: 'working' })  // a school level only goes with learning
    expect(phaseValue('Gap year', '2026-12', 12, '', '').activity).toBe(null)  // “I’ll say later”
  })

  test('lengths and months read as people say them', () => {
    expect([6, 12, 18, 24].map(lengthLabel)).toEqual(['6 months', '1 year', '1½ years', '2 years'])
    expect(monthLabel('2026-08')).toContain('2026')
  })

  test('a phase can have started years ago or start soon, and a kept month outside that stays offered', () => {
    const months = startMonths(new Date(Date.UTC(2026, 11, 8)))
    expect(months[0]).toBe('2020-12')
    expect(months[72]).toBe('2026-12')
    expect(months.at(-1)).toBe('2028-12')
    expect(startMonths(new Date(Date.UTC(2026, 11, 8)), '2015-09')[0]).toBe('2015-09')
  })
})

describe('coach activity thread feels like texting (Henry, 2026-12-08)', () => {
  const read = (file: string) => require('fs').readFileSync(require('path').join(__dirname, '..', '..', '..', file), 'utf8') as string
  const thread = read('CoachActivity/thread/CoachActivityThread.tsx')

  test('the thread uses the quiet scroll bar and brings each new turn to the top', () => {
    expect(thread).toContain('scrollbar-subtle')
    expect(thread).toContain('useTurnAnchor(anchor, reveal.shown')
  })

  test('Coach types its line before the card pops in', () => {
    expect(thread).toContain('state.thread.slice(0, reveal.shown)')
    expect(thread).toContain('reveal.typing')
  })

  test('Welcome’s phase and plan cards play inside the thread, not on a page after it', () => {
    expect(read('Onboarding/Coach/CoachOnboarding.tsx')).toContain('renderCard: ({ beatId, live, value, onKeep })')
    expect(thread).toContain("(owner.card.type as string) === 'host' && host?.renderCard")
  })
})
