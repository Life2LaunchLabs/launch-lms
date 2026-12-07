import { describe, expect, mock, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ useRouter: () => ({ push: () => undefined }) }))
const load = () => import('@components/Goals/phases/PhaseGoals')

const row = {
  goal_uuid: 'goal_1', title: 'Get a summer job in a retail or store-based setting', given_by: null, more_due: 0,
  progress: { done: 1, total: 6 },
  steps: [{ step_uuid: 's', type: 'step', title: 'Write a list of stores near you that hire at sixteen', reason: 'next', due_date: null, note: '' }],
} as never

describe('DEV-330 a long goal name stays inside a phone-width phase page', () => {
  test('every grid around the goal row has one track that can shrink below its content', async () => {
    const { ONE_TRACK, PhaseGoal } = await load()
    expect(ONE_TRACK).toContain('grid-cols-[minmax(0,1fr)]')
    expect(ONE_TRACK).toContain('min-w-0')
    const html = renderToStaticMarkup(<PhaseGoal row={row} color="#C9501E" orgslug="test" />)
    const grids = html.match(/class="grid [^"]*"/g) || []
    const outer = grids.filter((cls) => !cls.includes('place-items-center') && !cls.includes('flex-1'))
    expect(outer.length).toBe(3)
    for (const cls of outer) expect(cls).toContain('grid-cols-[minmax(0,1fr)]')
  })

  test('the name and the step title still truncate', async () => {
    const { PhaseGoal } = await load()
    const html = renderToStaticMarkup(<PhaseGoal row={row} color="#C9501E" orgslug="test" />)
    expect(/min-w-0 flex-1 truncate[^"]*">Get a summer job/.test(html)).toBe(true)
    expect(/truncate[^"]*">Write a list of stores/.test(html)).toBe(true)
  })
})
