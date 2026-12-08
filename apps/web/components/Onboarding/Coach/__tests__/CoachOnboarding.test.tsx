import { describe, expect, test } from 'bun:test'
import { landingPath, planLine } from '@components/Onboarding/Coach/CoachOnboarding'
import { lengthLabel, phaseToSave } from '@components/Onboarding/Coach/WelcomeEnding'
import type { CoachOnboardingResult } from '@services/onboarding/coach'

const PREVIEW = { letter: 'i', template_uuid: 'starter_plan_i', title: 'Get a job', goal_uuid: null, stage: { title: 'Get ready', steps: [] }, more_stages: 1 }
const result = (patch: Partial<CoachOnboardingResult>): CoachOnboardingResult => ({ phase_key: 'high', phase_title: 'High school', plan: 'i', goal_title: '', plan_preview: PREVIEW, ...patch })

describe('GS-1 onboarding with Coach', () => {
  test('CH-06 onboarding ends on the starter plan placed in the new phase', () => {
    expect(planLine('Maya', result({}))).toContain('It lives in High school, your first phase')
    expect(landingPath('studio', { goal_uuid: 'goal_1', phase_id: 'p1' }, null)).toContain('/plans/goal_1')
  })

  test('CH-08 a skipped phase says the plan lives in Getting started until they pick one', () => {
    const line = planLine('Maya', result({ phase_key: null, phase_title: 'Getting started', plan: 'f' }))
    expect(line).toBe('No problem, Maya. Here’s a plan for looking around. It lives in Getting started until you pick a phase.')
  })

  test('with no starter plan published yet, the learner lands on their new phase', () => {
    expect(planLine('Maya', result({ plan_preview: null }))).toContain('High school')
    expect(landingPath('studio', { goal_uuid: null, phase_id: 'p1' }, null)).toContain('/plans/phase/p1')
  })

  test('an invitation the learner came from still opens after onboarding; other addresses do not', () => {
    expect(landingPath('studio', { goal_uuid: 'goal_1' }, '/orgs/school/connect/invitation/abc')).toBe('/orgs/school/connect/invitation/abc')
    expect(landingPath('studio', { goal_uuid: 'goal_1' }, '//evil.example/invitation')).toContain('/plans/goal_1')
    expect(landingPath('studio', { goal_uuid: 'goal_1' }, '/orgs/school')).toContain('/plans/goal_1')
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

describe('GS-1 Welcome ending: nothing about the first phase is assumed', () => {
  test('the phase is saved as shown, with the learner’s changes', () => {
    expect(phaseToSave(' Junior year ', '2026-08', 10, 'learning', 'high', null)).toEqual({ phase_title: 'Junior year', starts: '2026-08', months: 10, activity: { kind: 'learning', level: 'high' }, goal: null })
    expect(phaseToSave('Working', '2026-12', 12, 'working', 'high', 'grow').activity).toEqual({ kind: 'working' })  // a school level only goes with learning
    expect(phaseToSave('Gap year', '2026-12', 12, '', '', null).activity).toBe(null)  // “I’ll say later”
  })

  test('lengths read as people say them', () => {
    expect([6, 12, 18, 24].map(lengthLabel)).toEqual(['6 months', '1 year', '1½ years', '2 years'])
  })
})
