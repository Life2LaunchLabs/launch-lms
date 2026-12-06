import { afterAll, beforeAll, expect, setSystemTime, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { SWRConfig } from 'swr'
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime'
import { GoalChatProvider } from '@components/Goals/chat/GoalChat'
import { GoalEditingProvider } from '@components/Goals/edit/GoalEditing'
import GoalPath from '@components/Goals/learner/GoalPath'
import { cardState } from '@components/Goals/learner/GoalStepCard'
import { trayEyebrow } from '@components/Goals/learner/PlanPanel'
import { connectKeys } from '@services/connect/connect'
import type { Goal } from '@services/goals/types'
import { goalChat, makeGoal } from './fixtures'

// The learner's goal page look (DEV-323): D-1 cards, each stage's D-2 divider sticking under the pinned plan header,
// the D-3 finish bar. The PN rules DEV-293 built still hold on it.

const router = { back() {}, forward() {}, refresh() {}, push() {}, replace() {}, prefetch() {} }
beforeAll(() => setSystemTime(new Date('2026-10-19T12:00:00Z')))
afterAll(() => setSystemTime())

function render(goal: Goal, selectedUuid = '') {
  return renderToStaticMarkup(<AppRouterContext.Provider value={router as never}>
    <SWRConfig value={{ provider: () => new Map(), fallback: { [connectKeys.goalChat(goal.goal_uuid)]: goalChat } }}>
      <GoalEditingProvider goal={goal} token="token" color="#3b82f6">
        <GoalChatProvider scope={{ goal }} token="token" orgslug="school">
          <GoalPath cards goal={goal} color="#3b82f6" selectedUuid={selectedUuid} onSelect={() => {}} viewer={{ orgslug: 'school', token: 'token', viewerUserId: 7 }} perspective="learner" />
        </GoalChatProvider>
      </GoalEditingProvider>
    </SWRConfig>
  </AppRouterContext.Provider>)
}
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const stateOf = (html: string, uuid: string) => html.match(new RegExp(`data-step-shell="${uuid}"[^>]*>\\s*<div class="grid[^"]*" data-step-state="([a-z-]+)"`))?.[1]

test('d1 each step shows the card state of where it stands, and the step sent back is the one Up next (PN-02, PN-51)', () => {
  const html = render(makeGoal())
  expect(stateOf(html, 'list')).toBe('done')
  expect(stateOf(html, 'resume')).toBe('waiting')
  expect(stateOf(html, 'choose')).toBe('sent-back')
  expect(stateOf(html, 'send')).toBe('locked')
  expect(stateOf(html, 'essay')).toBe('has-parts')
  expect(text(html)).toContain('Needs another look Pick a program')
})

test('d1 card states: Up next wins over what tapping does; a step that asks for nothing is a check (PN-11)', () => {
  const step = makeGoal().stages[1].steps[0]
  expect(cardState(step, { next: true, checks: true })).toBe('up-next')
  expect(cardState({ ...step, type: 'activity' }, { next: false, checks: false })).toBe('activity')
  expect(cardState(step, { next: false, checks: true })).toBe('check-only')
  expect(cardState({ ...step, state: 'done' }, { next: true, checks: true })).toBe('done')
})

test('pn52 waiting on review says who is reviewing on the card', () => {
  const goal = makeGoal()
  goal.stages[1].steps[1] = { ...goal.stages[1].steps[1], reviewer: { name: 'Ms. Rivera' } }
  expect(text(render(goal))).toContain('Ms. Rivera is reviewing')
})

test('pn04 each stage divider sticks under the plan header, with no separate stage card', () => {
  const html = render(makeGoal())
  // The divider names the stage and sticks below the pinned header; the stage card and its count are gone.
  expect(text(html)).toContain('Stage 2 Apply')
  expect(html).toContain('data-stage-divider="" class="pb-1.5 pt-[18px] sticky top-[calc(var(--test-persona-bar-h,0px)+var(--join-banner-h,0px)+var(--plan-header-h,0px))]')
  expect(text(html)).not.toContain('of 4 done')
  expect(html).not.toContain('rounded-2xl py-3 pl-4 pr-3')
  // The stage's count is still there to read, on its finish bar (PN-04 with PN-40).
  expect(text(html)).toContain('Finish stage 2 4 steps to go')
})

test('pn40 a stage finishes from the D-3 bar, disabled until its steps are done', () => {
  const html = render(makeGoal())
  expect(text(html)).toContain('Finish stage 2')
  const bar = html.slice(html.lastIndexOf('<button', html.indexOf('Finish stage 2')), html.indexOf('Finish stage 2'))
  expect(bar).toContain('disabled=""')
})

test('no tray opens until a step is asked for; then it opens on that step with where it sits', () => {
  expect(render(makeGoal())).not.toContain('data-step-tray')
  const goal = makeGoal()
  const essay = goal.stages[1].steps[0]
  expect(trayEyebrow(goal, essay)).toBe('Stage 2 · Due Oct 30')
})
