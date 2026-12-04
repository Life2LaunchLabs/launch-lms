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
