import type { GoalSummary } from '@services/goals/types'

/** The title a new goal gets until the learner names it in the launch flow (apps/api/src/services/goals/launch.py `start`). */
export const UNNAMED_DRAFT_TITLE = 'New goal'

/**
 * A draft the learner left before naming it (DEV-328): Add a goal makes one straight away, so backing out leaves it
 * behind. It stays out of the goal strip, Your goals and the goal list until it has a name.
 */
export function isUnnamedDraft(goal: Pick<GoalSummary, 'status' | 'title'>): boolean {
  return goal.status === 'draft' && (!goal.title?.trim() || goal.title.trim() === UNNAMED_DRAFT_TITLE)
}
