'use client'

import { createContext, useContext, type Dispatch, type SetStateAction } from 'react'
import type { HubChatStarter, HubEditOperation, HubEditRun, HubSurfaceHint } from '@services/hub/advisor'
import type { Resource } from '@services/resources/resources'

export type HubSurface = {
  path: string
  label: string
  selectionLabel?: string
  hint: HubSurfaceHint
}

export type HubEditReviewItem = {
  key: string
  label: string
  objectType: string
  targetId: string
}

export type HubEditContinuation = {
  id: string
  conversationUuid: string
  runUuid: string
  content: string
}

/**
 * Where the coach sits. ``open``: the conversation is out and the page is aside (phone)
 * or narrowed (wider screens). ``edge``: a conversation exists and the page is back, with
 * the coach's edge still showing. ``closed``: no conversation in view.
 */
export type HubCoachState = 'open' | 'edge' | 'closed'

/**
 * Something to start the coach with: a message, a conversation to resume, a resource, or a starter (a new
 * chat Coach opens with its own first line; nothing is sent in the person's name).
 */
export type HubCoachIntent = {
  prompt?: string
  starter?: HubChatStarter
  conversation?: string
  resource?: string
  /** A context's Coach room to open (CN-71), by its key: ``plan:<goal_uuid>``, ``portfolio``, ``group:<uuid>``, ``org``. */
  room?: string
  /**
   * The context the new chat (a prompt or starter) is started from, by its key (CN-75): a plan's step or Coach note on it
   * starts a chat tagged with the plan. Left out, as on Coach's home, the chat starts Unfiled.
   */
  from?: string
}

/** Which of the panel's tabs shows, where it has more than Coach (staff have Threads beside it). */
export type HubTab = 'coach' | 'threads'

export type HubContextValue = {
  surface: HubSurface | null
  // eslint-disable-next-line no-unused-vars
  setSurface: (surface: HubSurface | null) => void
  state: HubCoachState
  // eslint-disable-next-line no-unused-vars
  open: (intent?: HubCoachIntent) => void
  /** Puts the page back; the edge stays while a conversation exists. */
  tuck: () => void
  toggle: () => void
  /** Ends the conversation and removes the edge. */
  end: () => void
  /** On a computer, Coach fills the page beside the sidebar instead of sitting in the side panel (DEV-355). */
  fullScreen?: boolean
  /** Moves Coach between the side panel and full screen; left out where there is no full screen (phones, focused pages). */
  // eslint-disable-next-line no-unused-vars
  setFullScreen?: (on: boolean) => void
  /** The coach has something new the learner hasn't seen; drawn as a dot on the edge and nav. */
  unread: boolean
  // eslint-disable-next-line no-unused-vars
  attach: (resource: Resource) => void
  tab: HubTab
  /** Whether the panel has a Threads tab. */
  hasThreads: boolean
  /** Brings the panel out on Threads, with this thread open (null: the list; left out: as it was). */
  // eslint-disable-next-line no-unused-vars
  openThreads: (target?: unknown) => void
  editRun: HubEditRun | null
  setEditRun: Dispatch<SetStateAction<HubEditRun | null>>
  editOperations: HubEditOperation[]
  setEditOperations: Dispatch<SetStateAction<HubEditOperation[]>>
  editReviewItems: HubEditReviewItem[]
  setEditReviewItems: Dispatch<SetStateAction<HubEditReviewItem[]>>
  editContinuations: HubEditContinuation[]
  // eslint-disable-next-line no-unused-vars
  enqueueEditContinuation: (continuation: HubEditContinuation) => void
  // eslint-disable-next-line no-unused-vars
  removeEditContinuation: (id: string) => void
  // eslint-disable-next-line no-unused-vars
  clearEditContinuations: (runUuid?: string) => void
}

export const HubContext = createContext<HubContextValue | null>(null)

export function useHub() { return useContext(HubContext) }
