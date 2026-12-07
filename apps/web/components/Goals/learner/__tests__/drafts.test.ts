import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { isUnnamedDraft } from '@components/Goals/learner/drafts'

describe('DEV-328 a goal left in Add a goal before it was named shows nowhere', () => {
  test('a draft still called New goal, or with no title, is left out', () => {
    expect(isUnnamedDraft({ status: 'draft', title: 'New goal' })).toBe(true)
    expect(isUnnamedDraft({ status: 'draft', title: '  ' })).toBe(true)
  })

  test('a named draft and every set-up goal still show', () => {
    expect(isUnnamedDraft({ status: 'draft', title: 'Get a summer job' })).toBe(false)
    expect(isUnnamedDraft({ status: 'active', title: 'New goal' })).toBe(false)
  })

  test('the goal strip, Your goals and the goal list all come from the filtered goals', () => {
    const source = readFileSync(fileURLToPath(new URL('../GoalsWorkspace.tsx', import.meta.url)), 'utf8')
    expect(/const goals = React\.useMemo\(\(\) => all\.filter\([^\n]*!isUnnamedDraft\(goal\)/.test(source)).toBe(true)
    expect(source).toContain('const stripGoals = React.useMemo(() => goals.filter')
  })
})
