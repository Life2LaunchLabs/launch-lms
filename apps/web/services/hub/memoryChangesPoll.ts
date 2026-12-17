import type { Dispatch } from 'react'

/**
 * C-10 (DEV-377): Coach saves memories after its reply is sent, so the chat asks for what was saved from the
 * learner's message once the reply is on screen. It asks a few times, then stops quietly.
 * Kept free of path aliases so node's test runner can load it.
 */
export type MemoryChangesAnswer<T> = { pending: boolean; memory_changes: T[] }

export async function pollMemoryChanges<T>(
  load: () => Promise<MemoryChangesAnswer<T> | null>,
  onChanges: Dispatch<T[]>,
  { tries = 6, waitMs = 1500, wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms)) } = {},
): Promise<void> {
  for (let attempt = 0; attempt < tries; attempt += 1) {
    await wait(waitMs)
    let body: MemoryChangesAnswer<T> | null
    try {
      body = await load()
    } catch {
      return
    }
    if (!body) return
    if (body.pending) continue
    if (body.memory_changes.length) onChanges(body.memory_changes)
    return
  }
}
