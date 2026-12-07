import type { HubGoalDetailsChange, HubStageChange, HubStepChange } from '@services/hub/advisor'

type AnyChange = HubStepChange | HubStageChange | HubGoalDetailsChange

/** What a suggested change changes, as "row:field" keys (DEV-326); mirrors the API's suggestion_overlap. */
export function changeTargets(change: AnyChange): string[] {
  const row = 'step_uuid' in change ? change.step_uuid : 'stage_uuid' in change ? change.stage_uuid : 'goal'
  if ('remove' in change && change.remove) return [`${row}:remove`]
  const fields = ['title', 'description', 'milestone', 'timing', 'stage_uuid', 'stage_title']
    .filter((field) => {
      if (field === 'stage_uuid' && !('step_uuid' in change)) return false
      const value = (change as Record<string, unknown>)[field]
      return value !== undefined && value !== null && value !== ''
    })
    .map((field) => (field === 'stage_title' ? 'stage_uuid' : field))
  return [...new Set(fields)].map((field) => `${row}:${field}`)
}

/**
 * The changes to show: for each field of a row only the latest suggestion (DEV-326). Earlier ones it covers are
 * left out, so a step never shows two renames at once.
 */
export function latestChanges<T extends { change: AnyChange }>(items: T[]): T[] {
  return items.filter((item, index) => {
    const mine = changeTargets(item.change)
    const later = new Set(items.slice(index + 1).flatMap((other) => changeTargets(other.change)))
    return !mine.length || !mine.every((target) => later.has(target))
  })
}

/** Other waiting changes to the same field of the same row: they go when the learner keeps or drops this one. */
export function twinsOf<T extends { change: AnyChange }>(items: T[], localId: string): string[] {
  const settled = items.find((item) => item.change.local_id === localId)
  if (!settled) return []
  const targets = new Set(changeTargets(settled.change))
  return items.filter((item) => item.change.local_id !== localId && changeTargets(item.change).some((target) => targets.has(target))).map((item) => item.change.local_id)
}
