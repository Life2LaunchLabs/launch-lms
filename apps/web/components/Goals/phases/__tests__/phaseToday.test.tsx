import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime'
import { dayName, startNote, stepStatus, todayList } from '@components/Goals/phases/today'
import PhaseToday from '@components/Goals/phases/PhaseToday'
import { toolsCount, toolsState } from '@components/Goals/phases/PhaseTools'
import { PhaseHeader, PhaseTabs } from '@components/Plans/phase-parts'
import type { PhaseGoalRow, PhaseGoalStep } from '@services/goals/home'
import type { GoalSummary } from '@services/goals/types'
import type { LifeDoc, Phase } from '@services/life/life'

const today = new Date(2026, 11, 2, 9) // Wednesday, Dec 2
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const step = (title: string, reason: PhaseGoalStep['reason'], due_date: string | null = null, note = ''): PhaseGoalStep => ({ step_uuid: title, type: 'step', title, reason, due_date, note })
const row = (goal_uuid: string, title: string, icon: string, steps: PhaseGoalStep[], done_today: string[] = []): PhaseGoalRow => ({
  goal_uuid, title, icon, progress: { done: done_today.length, total: steps.length + done_today.length }, given_by: null, steps, more_due: 0, attention: false,
  done_today: done_today.map((t) => ({ step_uuid: t, type: 'step', title: t })),
})
const goal = (goal_uuid: string, title: string, icon: string): GoalSummary => ({ goal_uuid, title, icon, ownership: 'personal', source: 'personal', status: 'active', target_date: null, progress: { done: 0, total: 0 }, is_subject: true } as unknown as GoalSummary)

const ROWS = [
  row('g_job', 'Land a summer job', 'briefcase', [step('Finish your resume', 'due', '2026-12-07')], ['Make a list of places']),
  row('g_seminar', 'Junior seminar', 'book', [step('Reflection', 'overdue', '2026-12-01'), step('Watch: picking a career path', 'next')]),
  row('g_car', 'Get my driver’s license', 'compass', [step('Upload your permit photo', 'sent_back', null, 'the photo was blurry'), step('Log 10 practice hours', 'due', '2026-12-04')], ['Read the handbook', 'Book the test']),
]
const GOALS = [goal('g_car', 'Get my driver’s license', 'compass'), goal('g_job', 'Land a summer job', 'briefcase'), goal('g_seminar', 'Junior seminar', 'book')]
const COLORS: Record<string, string> = { g_car: 'blue', g_job: 'lime', g_seminar: 'violet' }
const router = { back() {}, forward() {}, refresh() {}, push() {}, replace() {}, prefetch() {} }
const withRouter = (node: React.ReactNode) => renderToStaticMarkup(<AppRouterContext.Provider value={router as never}>{node}</AppRouterContext.Provider>)
const page = (rows = ROWS) => withRouter(<PhaseToday rows={rows} goals={GOALS} finished={[]} colorOf={(uuid) => COLORS[uuid]} orgslug="org" onAdd={() => {}} />)

describe('Opening a phase lands on Goals: the Today list comes first, with the most pressing step in Start here', () => {
  test('one list from every goal, sent back, then overdue, then due soonest, then next', () => {
    const list = todayList(ROWS)
    expect(list.start?.title).toBe('Upload your permit photo')
    expect(list.rest.map((s) => s.title)).toEqual(['Reflection', 'Log 10 practice hours', 'Finish your resume', 'Watch: picking a career path'])
    expect(list.start?.goal.title).toBe('Get my driver’s license')
  })

  test('the page shows Today first, the Start here card with its Start button, then the other steps and the goals', () => {
    const html = page()
    const t = text(html)
    expect(t.indexOf('Today')).toBeLessThan(t.indexOf('Start here'))
    expect(t.indexOf('Start here')).toBeLessThan(t.indexOf('Reflection'))
    expect(t.indexOf('Reflection')).toBeLessThan(t.indexOf('Your goals'))
    expect(html).toContain('data-start-here')
    expect(t).toContain('Upload your permit photo Sent back: the photo was blurry Start')
  })

  test('a phase with no open goals shows its own way in instead', () => {
    expect(text(withRouter(<PhaseToday rows={[]} goals={[]} finished={[]} colorOf={() => 'blue'} orgslug="org" onAdd={() => {}} empty={<p>What are you working toward right now?</p>} />))).toBe('What are you working toward right now?')
  })
})

describe('Every step card shows its goal’s chip, in that goal’s color and icon', () => {
  test('each step on the list sits in its goal’s plan color with a chip naming the goal and its status', () => {
    const html = page()
    expect(html.match(/data-goal-chip/g)?.length).toBe(5) // Start here and the four other steps; done today stays folded
    // Each step carries its own goal's color: Reflection is the seminar's violet, the resume the job's green.
    const reflection = html.slice(html.lastIndexOf('<li', html.indexOf('Reflection')), html.indexOf('Reflection'))
    expect(reflection).toContain('--plan-face:#8A38F5')
    const resume = html.slice(html.lastIndexOf('<li', html.indexOf('Finish your resume')), html.indexOf('Finish your resume'))
    expect(resume).toContain('--plan-face:#1FAF73')
    expect(text(html)).toContain('Reflection Junior seminar Overdue since ')
    // The chip's icon is the goal's own (briefcase for the job).
    expect(html.slice(html.indexOf('Finish your resume'))).toContain('lucide-briefcase')
  })

  test('statuses read as the frames do', () => {
    expect(stepStatus(step('x', 'sent_back', null, 'blurry'), today)).toBe('Sent back')
    expect(stepStatus(step('x', 'overdue', '2026-12-01'), today)).toBe('Overdue since yesterday')
    expect(stepStatus(step('x', 'due', '2026-12-04'), today)).toBe(`Due ${dayName('2026-12-04', today)}`)
    expect(stepStatus(step('x', 'next'), today)).toBe('Up next')
    expect(startNote(step('x', 'sent_back', null, 'the photo was blurry'), today)).toBe('Sent back: the photo was blurry')
    expect(dayName('2026-12-02', today)).toBe('today')
  })
})

describe('Finishing a step fills a segment, updates the x of y done count and moves the step into done today', () => {
  test('steps finished today count toward x of y and fill one segment each', () => {
    expect(todayList(ROWS).count).toEqual({ done: 3, total: 8 })
    const html = page()
    expect(text(html)).toContain('3 of 8 done')
    expect(html.match(/data-filled="true"/g)?.length).toBe(3)
    expect(html).toContain('aria-valuenow="3"')
  })

  test('finishing one more moves it out of the list into done today', () => {
    const after = ROWS.map((r) => r.goal_uuid === 'g_car' ? row('g_car', r.title, 'compass', [step('Log 10 practice hours', 'due', '2026-12-04')], ['Read the handbook', 'Book the test', 'Upload your permit photo']) : r)
    const list = todayList(after)
    expect(list.count).toEqual({ done: 4, total: 8 })
    expect(list.start?.title).toBe('Reflection')
    expect(list.done.map((d) => d.title)).toContain('Upload your permit photo')
    const html = page(after)
    expect(text(html)).toContain('4 done today Show')
    expect(html.match(/data-filled="true"/g)?.length).toBe(4)
  })
})

describe('The tabs switch between Goals, Resources and Tools; the selected tab is clear but subtle', () => {
  const tabs = [
    { key: 'goals' as const, label: 'Goals', progress: { done: 3, total: 8 } },
    { key: 'resources' as const, label: 'Resources', line: '3 new' },
    { key: 'tools' as const, label: 'Tools', progress: { done: 1, total: 4 } },
  ]
  test('three tab cards with their own progress, one selected', () => {
    const html = renderToStaticMarkup(<PhaseTabs tabs={tabs} value="goals" onChange={() => {}} />)
    expect(text(html)).toBe('Goals 3/8 Resources 3 new Tools 1/4')
    expect(html.match(/role="tab"/g)?.length).toBe(3)
    expect(html.match(/aria-selected="true"/g)?.length).toBe(1)
    // Selected: the brand edge, label and pointer. The others keep a solid card and their readable label.
    const [goals, resources] = html.split('role="tab"').slice(1)
    expect(goals).toContain('border-color:var(--org-primary-color)')
    expect(goals).toContain('<svg')
    expect(resources).toContain('border-color:transparent')
    expect(resources).toContain('color:hsl(var(--foreground))')
    expect(resources).not.toContain('<svg')
  })

  test('selecting Tools moves the selection', () => {
    const html = renderToStaticMarkup(<PhaseTabs tabs={tabs} value="tools" onChange={() => {}} />)
    expect(html.split('role="tab"')[3]).toContain('aria-selected="true"')
  })
})

describe('Tools: set up once, then overviews', () => {
  const phase: Phase = { id: 'senior', title: 'Senior year', kind: 'school', months: 10, lines: [], place: 'city:OR:portland', place_label: 'Portland, OR', notes: [{ id: 'n1', text: 'Ask about the pool job', at: '2026-12-01' }] } as Phase
  const line = { phases: [phase] } as unknown as LifeDoc
  test('Tools counts the tools set up: details all set, a budget, a chosen threshold, any note', () => {
    const state = toolsState({ phase, line, lineHere: phase, projection: null, threshold: { open: 1, total: 5 } })
    expect(state.details.total).toBe(4)
    expect(state.notes.length).toBe(1)
    expect(toolsCount(state)).toEqual({ done: 1, total: 4 })
    expect(toolsCount(toolsState({ phase, line, lineHere: phase, projection: null, threshold: { open: 2, total: 5, chosen: 'College' } }))).toEqual({ done: 2, total: 4 })
  })
})

describe('Only Launch look tokens: shell for the lower surface, popover for the sheet', () => {
  test('the photo fades into the shell surface and the page sits on a popover sheet', () => {
    const html = renderToStaticMarkup(<PhaseHeader title="Senior year" when="Now · 6 months left" detail="Portland, OR" onBack={() => {}} tabs={<span>tabs</span>}><p>sheet</p></PhaseHeader>)
    expect(html).toContain('to-[hsl(var(--shell))]')
    expect(html).toContain('bg-shell')
    const sheet = html.slice(html.indexOf('data-phase-sheet'), html.indexOf('>', html.indexOf('data-phase-sheet')))
    expect(sheet).toContain('bg-popover')
    expect(sheet).toContain('md:rounded-[28px]')
    expect(text(html)).toBe('Map Now · 6 months left Senior year Portland, OR tabs sheet')
  })
})
