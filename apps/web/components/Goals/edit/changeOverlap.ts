/** One row change Coach suggested (step, stage or goal details), as far as overlap goes. */
type Change = { local_id: string; remove?: boolean; title?: string; description?: string; stage_uuid?: string; milestone?: string; timing?: string }
type Item = { runUuid: string; change: Change }
/** A suggestion hidden behind a newer one; settled along with it. */
export type HiddenChange = { runUuid: string; localId: string }

const FIELDS = ['title', 'description', 'stage_uuid', 'milestone', 'timing'] as const

/** What a change touches on its row; removing the row touches everything. */
export function changeTouches(change: Change): Set<string> {
  return change.remove ? new Set(['remove', ...FIELDS]) : new Set(FIELDS.filter((key) => change[key]))
}

const overlap = (a: Change, b: Change) => { const touched = changeTouches(a); return a.remove || b.remove || [...changeTouches(b)].some((key) => touched.has(key)) }

/**
 * One suggestion per thing on a row (DEV-326): when Coach suggested two changes to the same thing on the same row (two
 * renames of one step), only the newest shows, and it carries the others so keeping or dropping it settles them too.
 * ``row`` names the row a change is on; items come oldest first.
 */
// eslint-disable-next-line no-unused-vars
export function collapseChanges<T extends Item>(items: T[], row: (item: T) => string): (T & { hides: HiddenChange[] })[] {
  const shown: (T & { hides: HiddenChange[] })[] = []
  for (const item of [...items].reverse()) {
    const newer = shown.find((other) => row(other) === row(item) && overlap(other.change, item.change))
    if (newer) newer.hides.push({ runUuid: item.runUuid, localId: item.change.local_id })
    else shown.push({ ...item, hides: [] })
  }
  return shown.reverse()
}
