import type { Dispatch } from 'react'
import { getAPIUrl } from '@services/config/config'
import { RequestBodyWithAuthHeader } from '@services/utils/ts/requests'
import type { HubMemory } from '@services/hub/advisor'
import { pollMemoryChanges, type MemoryChangesAnswer } from '@services/hub/memoryChangesPoll'

/** C-10 (DEV-377): what Coach saved from the learner's message, asked for after the reply is on screen. */
export function followMemoryChanges(orgId: number, messageUuid: string, accessToken: string, onChanges: Dispatch<HubMemory[]>): Promise<void> {
  return pollMemoryChanges<HubMemory>(async () => {
    const response = await fetch(`${getAPIUrl()}hub/messages/${encodeURIComponent(messageUuid)}/memory-changes?org_id=${encodeURIComponent(orgId)}`,
      RequestBodyWithAuthHeader('GET', null, null, accessToken))
    return response.ok ? ((await response.json()) as MemoryChangesAnswer<HubMemory>) : null
  }, onChanges)
}
