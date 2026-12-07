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
 * The step's line on the path once a try is finished (PN-62): the score and the tries left, not how far
 * through the pages they got. Null while a try is under way or there is no result yet.
 */
export function resultStatusLine(result: ActivityStepResult | null | undefined): string | null {
  if (!result || result.retrying) return null
  const best = Math.round(result.best_score_percent)
  const score = result.show_score ? (result.tries_used > 1 ? tr('goals.activity_result.best_score_short', 'Best score {{best}}%', { best }) : tr('goals.activity_result.scored_short', 'Scored {{best}}%', { best })) : null
  let tries: string | null = null
  if (!result.passed && result.tries_left !== null && result.tries_left !== undefined) {
    tries = result.tries_left === 0 ? tr('goals.activity_result.no_tries_left_short', 'No tries left')
      : result.tries_left === 1 ? tr('goals.activity_result.one_try_left', '1 try left') : tr('goals.activity_result.tries_left', '{{count}} tries left', { count: result.tries_left })
  }
  if (score && tries) return `${score} · ${tries.charAt(0).toLowerCase()}${tries.slice(1)}`
  return score || tries || tr('goals.activity_result.finished', 'Finished')
}

/** The message as a try ends without passing: it invites another try only while one is left. */
export function failedTryMessage(tries_left: number | null | undefined, failureMessage?: string | null): string {
  if (tries_left === 0) return tr('goals.activity_result.finished_no_tries_left', 'Activity finished. No tries left, so your best score counts.')
  return failureMessage || tr('goals.goal_activity_player.activity_finished_review_your_answers', 'Activity finished. Review your answers and try again when you are ready.')
}
