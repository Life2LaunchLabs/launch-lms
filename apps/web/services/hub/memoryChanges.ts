import { getAPIUrl } from '@services/config/config'
import { RequestBodyWithAuthHeader } from '@services/utils/ts/requests'
import type { Dispatch } from 'react'
import type { HubMemory } from '@services/hub/advisor'

/**
 * C-10 (DEV-377): Coach saves memories after its reply is sent, so the chat asks for what was saved from the
 * learner's message once the reply is on screen. It asks a few times, then stops quietly.
 */
export async function followMemoryChanges(
  orgId: number, messageUuid: string, accessToken: string, onChanges: Dispatch<HubMemory[]>,
  { tries = 6, waitMs = 1500, wait = (ms: number) => new Promise((done) => setTimeout(done, ms)) } = {},
): Promise<void> {
  for (let attempt = 0; attempt < tries; attempt += 1) {
    await wait(waitMs)
    try {
      const response = await fetch(`${getAPIUrl()}hub/messages/${encodeURIComponent(messageUuid)}/memory-changes?org_id=${encodeURIComponent(orgId)}`,
        RequestBodyWithAuthHeader('GET', null, null, accessToken))
      if (!response.ok) return
      const body = (await response.json()) as { pending: boolean; memory_changes: HubMemory[] }
      if (body.pending) continue
      if (body.memory_changes.length) onChanges(body.memory_changes)
      return
    } catch {
      return
    }
  }
}
