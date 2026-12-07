import { describe, expect, test } from 'bun:test'
import { failedTryMessage, resultStatusLine, scoreLine, triesLine } from '@components/Goals/steps/activityResult'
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

describe('DEV-329 a finished try shows its result on the step card, not how far through it was', () => {
  const step = (result: ActivityStepResult | null, patch: Record<string, unknown> = {}) => ({ status: 'in_progress', fraction: 0, reference: { result }, ...patch }) as never

  test('after one try below the pass mark: the score and the tries left', () => {
    expect(activity.statusLine?.(step(result({ tries_left: 1 })))).toBe('Scored 50% · 1 try left')
  })

  test('out of tries: the best score and no tries left', () => {
    expect(activity.statusLine?.(step(result({ tries_used: 2, tries_left: 0, can_retry: false, score_percent: 40 })))).toBe('Best score 50% · no tries left')
  })

  test('a hidden score still says the tries; no limit and no score says finished', () => {
    expect(resultStatusLine(result({ show_score: false, tries_left: 1 }))).toBe('1 try left')
    expect(resultStatusLine(result({ show_score: false, tries_left: null }))).toBe('Finished')
  })

  test('while another try is under way, or before any result, the pages read through show', () => {
    expect(activity.statusLine?.(step(result({ retrying: true }), { fraction: 0.5 }))).toBe('50% through')
    expect(activity.statusLine?.(step(null, { fraction: 0.25 }))).toBe('25% through')
  })

  test('the end message only invites another try while one is left', () => {
    expect(failedTryMessage(1)).toBe('Activity finished. Review your answers and try again when you are ready.')
    expect(failedTryMessage(null, 'Have another look.')).toBe('Have another look.')
    expect(failedTryMessage(0, 'Have another look.')).toBe('Activity finished. No tries left, so your best score counts.')
  })
})
