import { describe, expect, test } from 'bun:test'
import { resultShort, scoreLine, triesLine } from '@components/Goals/steps/activityResult'
import { activity } from '@components/Goals/steps/linked'
import type { ActivityStepResult } from '@services/goals/types'

const result = (patch: Partial<ActivityStepResult> = {}): ActivityStepResult => ({
  score_percent: 50, best_score_percent: 50, pass_mark: 80, passed: false, show_score: true, retrying: false,
  tries_used: 1, tries_left: 2, max_tries: 3, can_retry: true, ...patch,
})

describe('PN-62 an activity with a score shows the result and the tries left', () => {
  test('the first try shows its score against the pass mark', () => {
    expect(scoreLine(result())).toBe('You scored 50% · pass mark 80%')
  })

  test('after more tries the best score is the one shown, since it counts', () => {
    expect(scoreLine(result({ tries_used: 2, score_percent: 20, best_score_percent: 60 }))).toBe('Best score 60% · pass mark 80%')
  })

  test('an activity set to hide scores shows none', () => {
    expect(scoreLine(result({ show_score: false }))).toBe(null)
  })

  test('tries left follow the activity setup, and none show without a limit or once passed', () => {
    expect(triesLine(result())).toBe('2 tries left')
    expect(triesLine(result({ tries_left: 1 }))).toBe('1 try left')
    expect(triesLine(result({ tries_left: 0, can_retry: false }))).toBe('No tries left. Your best score counts.')
    expect(triesLine(result({ tries_left: null, max_tries: null }))).toBe(null)
    expect(triesLine(result({ passed: true }))).toBe(null)
  })
})

describe('DEV-329 a scored activity card shows the result after a try, not how far through it got', () => {
  test('the card line is the score and the tries left, then the best score and none left', () => {
    expect(resultShort(result({ tries_left: 1 }))).toBe('Scored 50% · 1 try left')
    expect(resultShort(result({ tries_used: 2, tries_left: 0, can_retry: false }))).toBe('Best score 50% · No tries left')
    expect(resultShort(result({ show_score: false, tries_left: 1 }))).toBe('1 try left')
    expect(resultShort(null)).toBe(null)
  })

  test('the activity step uses it in place of "0% through" once a try is finished', () => {
    const step = { type: 'activity', status: 'in_progress', fraction: 0, reference: { result: result({ tries_left: 1 }) } } as never
    expect(activity.statusLine?.(step)).toBe('Scored 50% · 1 try left')
    expect(activity.statusLine?.({ type: 'activity', status: 'in_progress', fraction: 0.4, reference: null } as never)).toBe('40% through')
  })
})
