import type { ActivityStepResult } from '@services/goals/types'
import { tr } from '@/lib/tr'

/** The score line on a scored activity step (PN-62): the best score against the pass mark, unless the activity hides scores. */
export function scoreLine(result: ActivityStepResult | null | undefined): string | null {
  if (!result || !result.show_score) return null
  const best = Math.round(result.best_score_percent)
  if (result.tries_used > 1) return tr('goals.activity_result.best_score', 'Best score {{best}}% · pass mark {{mark}}%', { best, mark: result.pass_mark })
  return tr('goals.activity_result.score', 'You scored {{best}}% · pass mark {{mark}}%', { best, mark: result.pass_mark })
}

/** How many tries are left, as the activity is set up; nothing when it has no limit or they passed. */
export function triesLine(result: ActivityStepResult | null | undefined): string | null {
  if (!result || result.passed || result.tries_left === null || result.tries_left === undefined) return null
  if (result.tries_left === 0) return tr('goals.activity_result.no_tries_left', 'No tries left. Your best score counts.')
  return result.tries_left === 1 ? tr('goals.activity_result.one_try_left', '1 try left') : tr('goals.activity_result.tries_left', '{{count}} tries left', { count: result.tries_left })
}

/**
 * The short result on a scored activity step's card once a try is finished (DEV-329): the score, or the best score
 * after more than one try, and the tries left; never how far through the pages they got.
 */
export function resultShort(result: ActivityStepResult | null | undefined): string | null {
  if (!result || !result.tries_used) return null
  const best = Math.round(result.best_score_percent)
  const score = !result.show_score ? null : result.tries_used > 1 ? tr('goals.activity_result.best_short', 'Best score {{best}}%', { best }) : tr('goals.activity_result.scored_short', 'Scored {{best}}%', { best })
  const left = result.passed || result.tries_left === null || result.tries_left === undefined ? null
    : result.tries_left === 0 ? tr('goals.activity_result.no_tries_left_short', 'No tries left')
      : result.tries_left === 1 ? tr('goals.activity_result.one_try_left', '1 try left') : tr('goals.activity_result.tries_left', '{{count}} tries left', { count: result.tries_left })
  return [score, left].filter(Boolean).join(' · ') || null
}
