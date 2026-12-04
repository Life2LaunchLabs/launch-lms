import { describe, expect, test } from 'bun:test'
import { finishLine, madeHref, stageChips, stepsToGo } from '@components/Goals/learner/StageFinish'
import type { Stage, StageSummary } from '@services/goals/types'

const stage = (states: string[], fields: Partial<Stage> = {}) => ({ stage_uuid: 's1', title: 'Pick my piece', steps: states.map((state) => ({ state })), ...fields } as unknown as Stage)

describe('PN-40 each stage ends with a way to finish it, open once every step is done', () => {
  test('it says how many steps are left, and nothing once it is finished', () => {
    expect(finishLine(stage(['done', 'open', 'locked']))).toBe('2 steps to go')
    expect(finishLine(stage(['done', 'open']))).toBe('1 step to go')
    expect(finishLine(stage(['done', 'done']))).toBe('Every step is done')
    expect(finishLine(stage(['done'], { finished_at: '2026-12-04T10:00:00' }))).toBe('')
  })

  test('the API count wins over the path, so an excused step counts as done', () => {
    expect(stepsToGo(stage(['done', 'open'], { to_go: 0 }))).toBe(0)
    expect(stepsToGo(stage(['done', 'open']))).toBe(1)
  })
})

describe('PN-41 finishing celebrates the stage, then lists everything it made', () => {
  const summary = { steps: 4, days: 12, outcomes: 2 } as StageSummary
  test('the celebration counts steps, days and outcomes', () => {
    expect(stageChips(summary)).toEqual(['4 steps', '12 days', '2 outcomes'])
    expect(stageChips({ ...summary, steps: 1, days: 1, outcomes: 0 })).toEqual(['1 step', '1 day'])
  })

  test('each thing opens where it is: the portfolio item, or the step', () => {
    expect(madeHref({ kind: 'project', item_uuid: 'p1', title: 'River trail', step_uuid: 'st1', line: '' }, 'g1')).toBe('/portfolio/projects/p1')
    expect(madeHref({ kind: 'experience', item_uuid: 't1', title: 'Art center', step_uuid: 'st1', line: '' }, 'g1')).toBe('/portfolio/timeline/t1')
    expect(madeHref({ kind: 'files', item_uuid: null, title: 'Sketchbooks', step_uuid: 'st2', line: '' }, 'g1')).toBe('/plans/g1?step=st2')
  })
})
