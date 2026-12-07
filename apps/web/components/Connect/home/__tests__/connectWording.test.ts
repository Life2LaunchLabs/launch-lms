import { describe, expect, test } from 'bun:test'
import { narrowsFor } from '@components/Connect/home/AllThreads'
import { orgPlanLine } from '@components/Connect/home/ConnectPages'

describe('FEED-745 staff get no Your team chip in All threads', () => {
  test('learners narrow by All, Unread, Plans, Your team and Groups; staff by the same without Your team', () => {
    expect(narrowsFor(false).map((item) => item.label())).toEqual(['All', 'Unread', 'Plans', 'Your team', 'Groups'])
    expect(narrowsFor(true).map((item) => item.label())).toEqual(['All', 'Unread', 'Plans', 'Groups'])
  })
})

describe('FEED-729 a school page fits someone on a learner’s team', () => {
  test('a learner sees the plans the school gave them', () => {
    expect(orgPlanLine(false, 1, 1)).toBe('1 plan from them')
    expect(orgPlanLine(false, 3, 2)).toBe('3 plans from them')
  })
  test('a team member sees the plans they help on, as many as are listed', () => {
    expect(orgPlanLine(true, 0, 1)).toBe('Helping on 1 plan')
    expect(orgPlanLine(true, 0, 2)).toBe('Helping on 2 plans')
  })
})
