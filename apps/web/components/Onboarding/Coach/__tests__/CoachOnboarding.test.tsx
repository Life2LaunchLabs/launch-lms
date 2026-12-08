import { describe, expect, test } from 'bun:test'
import { landingPath, nameChoices, planLine } from '@components/Onboarding/Coach/CoachOnboarding'
import type { CoachOnboardingResult } from '@services/onboarding/coach'

const PREVIEW = { letter: 'i', template_uuid: 'starter_plan_i', title: 'Get a job', goal_uuid: null, stage: { title: 'Get ready', steps: [] }, more_stages: 1 }
const result = (patch: Partial<CoachOnboardingResult>): CoachOnboardingResult => ({ phase_key: 'high', phase_title: 'High school', plan: 'i', goal_title: '', plan_preview: PREVIEW, ...patch })

describe('GS-1 onboarding with Coach', () => {
  test('CH-03 the name question offers the names on the account as choices, and still takes a typed name', () => {
    expect(nameChoices({ first_name: 'Maya', last_name: 'Rivera', username: 'maya' })).toEqual(['Maya', 'Maya Rivera'])
    expect(nameChoices({ preferred_name: 'Mo', first_name: 'Mohammed', last_name: 'Ali', username: 'mali7' })).toEqual(['Mo', 'Mohammed Ali', 'mali7'])
    expect(nameChoices({ username: 'sky' })).toEqual(['sky'])
    expect(nameChoices(null)).toEqual([])  // no names on the account: the typed box is the only way in
  })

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
  const source = require('fs').readFileSync(require('path').join(__dirname, '..', 'CoachOnboarding.tsx'), 'utf8') as string

  test('nothing is focused when the page opens, so the keyboard does not cover Coach on arrival', () => {
    expect(source).not.toContain('autoFocus')
  })

  test('with the keyboard up, the page fits above it and the name question uses the small face beside the line', () => {
    expect(source).toContain('useOnScreenKeyboard(typing)')
    expect(source).toContain("const bigCoach = beat === 'name' && !keyboard.open")
  })
})
