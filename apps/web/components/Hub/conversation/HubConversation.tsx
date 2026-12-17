'use client'

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'react-hot-toast'
import { useHub, type HubCoachIntent } from '@components/Hub/HubContext'
import { usePageTitle } from '@components/Contexts/PageTitleContext'
import { useOrg } from '@components/Contexts/OrgContext'
import { useLHSession } from '@components/Contexts/LHSessionContext'
import {
  archiveHubConversation, askHubAdvisor, concludeHubEditRun, getActiveHubEditRun, getHubConversation, HubAdvisorMessage, HubAdvisorResource,
  HubChatStarter, HubConversationSummary, HubSuggestedAction, listHubConversations, recordHubSearch, renameHubConversation,
  resolveHubSuggestedAction, saveHubConversationState,
} from '@services/hub/advisor'
import { getResource, Resource } from '@services/resources/resources'
import { getUriWithOrg, routePaths } from '@services/config/config'
import { answerHubQuestions, type HubQuestionAnswer } from '@services/hub/questions'; import { followMemoryChanges } from '@services/hub/memoryChanges'
import HubHeader from './HubHeader'
import HubMemoryNotice from './HubMemoryNotice'
import HubComposer, { COMPOSER_MIN_HEIGHT, type HubComposerHandle } from './HubComposer'
import HubThread, { type HubConversationMessage } from './HubThread'
import HubHome from '../home/HubHome'
import { CoachNoteCards } from '@components/Goals/coach/CoachNotes'
import HubResourceTray from '../resources/HubResourceTray'
import { asAdvisorResource } from '../resources/HubResourceContext'
import { addHubContextResource, addHubContextResources, hubAdvisorHistory, inferHubResponseKind, newHubTranscriptResources, removeHubContextResource, restoreSubmittedDraft } from '@services/hub/interaction'
import { buildHubRunTimeline, mergePendingHubEditOperations, placeHubRunTimeline, recoverHubEditOperations, unreviewedSuggestions } from './editRunTimeline'
import EndSessionDialog from './EndSessionDialog'; import { advisorErrorMessage, failedReplyContent } from './advisorError'; import HubReplyError from './HubReplyError'
import useHubMemory from './useHubMemory'; import useHubEditRun from './useHubEditRun'
import CoachRoom, { CoachRoomBar } from '../coach/CoachRoom'; import ChatTags from '../coach/ChatTags'
import useCoachRoom from '../coach/useCoachRoom'; import { planContext } from '@services/hub/coachRooms'

import { tr } from '@/lib/tr'; import { coachFace } from '../library/coachFaces'
type HubConversationProps = {
  orgslug: string
  /** True while the coach is out; sending is only allowed then (continuations aside). */
  active: boolean
  intent: (HubCoachIntent & { id: number }) | null
  onIntentConsumed: () => void
  /** Increments when the learner ends the conversation from outside the coach. */
  endSignal: number
  /* eslint-disable no-unused-vars */
  onStartedChange: (started: boolean) => void
  /* eslint-enable no-unused-vars */
  onReply: () => void
}

/** One conversation with Coach, next to whatever page the learner is on. */
export default function HubConversation({ orgslug, active, intent, onIntentConsumed, endSignal, onStartedChange, onReply }: HubConversationProps) {
  const router = useRouter()
  const hub = useHub()
  const pageTitle = usePageTitle()
  const org = useOrg() as any
  const session = useLHSession() as any
  const accessToken = session?.data?.tokens?.access_token
  const storageKey = `launchlms:hub-thread:${org?.id}:${session?.data?.user?.id}`
  const alive = useRef(true)
  const loadSequence = useRef(0)
  useEffect(() => { alive.current = true; return () => { alive.current = false; loadSequence.current += 1 } }, [])
  const [messages, setMessages] = useState<HubConversationMessage[]>([])
  const [conversationUuid, setConversationUuid] = useState<string | null>(null)
  const [conversationTitle, setConversationTitle] = useState('')
  const [conversations, setConversations] = useState<HubConversationSummary[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [conversationLoading, setConversationLoading] = useState(false)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  // What shows while Coach works: the person hears back at once, before a long think (FEED-115).
  const [sendingNote, setSendingNote] = useState('')
  const [error, setError] = useState('')
  const [contextResources, setContextResources] = useState<HubAdvisorResource[]>([])
  const [pendingResources, setPendingResources] = useState<HubAdvisorResource[]>([])
  const [trayUuid, setTrayUuid] = useState<string | null>(null)
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [composerHeight, setComposerHeight] = useState(COMPOSER_MIN_HEIGHT)
  const [overlayHeight, setOverlayHeight] = useState(0)
  const scrollRef = useRef<HTMLDivElement>(null)
  const composerRef = useRef<HubComposerHandle>(null)
  const messageSequenceRef = useRef(0)
  const introducedResourceUuidsRef = useRef(new Set<string>())
  const stateSaveQueueRef = useRef<Promise<void>>(Promise.resolve())
  const advisorAbortRef = useRef<AbortController | null>(null)
  const pendingSubmissionRef = useRef<{ content: string; preserveDraft: boolean; allowHidden?: boolean } | null>(null)
  const continuationInFlightRef = useRef<string | null>(null)
  const attemptedContinuationsRef = useRef(new Set<string>())
  const automaticallyStartedRunsRef = useRef(new Set<string>())
  const restoredRef = useRef(false)
  // A chat a page button opened: Coach's first line is showing and goes to Coach with the first reply.
  const starterRef = useRef<HubChatStarter | null>(null)
  const conversationStarted = Boolean(conversationUuid || messages.length > 0)
  const inChat = useMemo(() => new Set(contextResources.map((resource) => resource.resource_uuid)), [contextResources])
  const timelineSlots = useMemo(() => placeHubRunTimeline(buildHubRunTimeline(hub?.editRun?.events || []), messages), [messages, hub?.editRun?.events])
  const reportError = useCallback((message: string) => setError(message), [])
  const memory = useHubMemory(org?.id, accessToken, reportError)
  const editing = useHubEditRun({ hub, orgslug, orgId: org?.id, accessToken, messages, onError: reportError })
  const coach = useCoachRoom({ orgId: org?.id, token: accessToken, onError: reportError })

  useEffect(() => { onStartedChange(conversationStarted) }, [conversationStarted, onStartedChange])

  const rememberConversation = (uuid: string | null) => {
    if (!alive.current) return
    try { if (uuid) sessionStorage.setItem(storageKey, uuid); else sessionStorage.removeItem(storageKey) } catch { /* storage is optional */ }
  }

  const refreshHistory = useCallback(async () => {
    if (!accessToken || !org?.id) return
    setHistoryLoading(true)
    try {
      const history = await listHubConversations(org.id, accessToken)
      if (alive.current) setConversations(history)
    } catch (historyError: any) {
      setError(historyError?.message || tr('lit.hub_conversation.conversation_history_is_unavailable', 'Conversation history is unavailable.'))
    } finally {
      setHistoryLoading(false)
    }
  }, [accessToken, org?.id])

  useEffect(() => { if (!conversationUuid) void refreshHistory() }, [conversationUuid, refreshHistory])

  const openConversation = async (uuid: string, openResources = false) => {
    if (!accessToken || !org?.id || sending) return
    const load = ++loadSequence.current
    setConversationLoading(true)
    setError('')
    try {
      const conversation = await getHubConversation(org.id, uuid, accessToken)
      if (!alive.current || load !== loadSequence.current) return
      const restored = conversation.messages.map((message) => ({
        id: message.id, role: message.role, content: message.content, resources: message.resources, resourceLabel: message.resource_label,
        searchQuery: message.search_query, createdAt: message.created_at, memories: message.memories, page_context: message.page_context, suggestedActions: message.suggested_actions, questions: message.questions, goal_draft: message.goal_draft, emote: message.emote,
      }))
      setMessages(restored)
      setConversationUuid(conversation.conversation_uuid)
      setConversationTitle(conversation.title)
      setContextResources(conversation.context_resources)
      coach.setChatTags(conversation.contexts || [])
      setPendingResources([])
      setTrayUuid(openResources ? conversation.context_resources.at(-1)?.resource_uuid ?? null : null)
      introducedResourceUuidsRef.current = new Set(restored.flatMap((message) => (message.resources || []).map((resource) => resource.resource_uuid)))
      rememberConversation(conversation.conversation_uuid)
      getActiveHubEditRun(org.id, uuid, accessToken)
        .then((result) => {
          if (!alive.current || load !== loadSequence.current) return
          hub?.setEditRun(result.edit_run)
          hub?.setEditOperations(recoverHubEditOperations(result.edit_run))
        })
        .catch(() => { if (alive.current && load === loadSequence.current) hub?.setEditRun(null) })
    } catch (loadError: any) {
      if (!alive.current || load !== loadSequence.current) return
      setError(loadError?.message || tr('lit.hub_conversation.this_conversation_could_not_be', 'This conversation could not be opened.'))
      if (loadError?.status === 404) rememberConversation(null)
    } finally {
      if (alive.current && load === loadSequence.current) setConversationLoading(false)
    }
  }

  // Pick the session's conversation back up after navigation or a reload.
  useEffect(() => {
    if (restoredRef.current || !accessToken || !org?.id) return
    restoredRef.current = true
    if (intent?.conversation) return
    try {
      const uuid = sessionStorage.getItem(storageKey)
      if (uuid) void openConversation(uuid)
    } catch { /* history remains available without session storage */ }
  }, [accessToken, org?.id, storageKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const persistState = (nextMessages: HubConversationMessage[], nextContext: HubAdvisorResource[]) => {
    if (!conversationUuid || !accessToken || !org?.id) return
    const uuid = conversationUuid
    const state = {
      context_resource_uuids: nextContext.map((resource) => resource.resource_uuid),
      message_resources: nextMessages.filter((message) => message.id.startsWith('hub_message_')).map((message) => ({
        message_uuid: message.id, resource_uuids: (message.resources || []).map((resource) => resource.resource_uuid), label: message.resourceLabel,
      })),
    }
    stateSaveQueueRef.current = stateSaveQueueRef.current.catch(() => undefined)
      .then(() => saveHubConversationState(org.id, uuid, accessToken, state))
      .catch((stateError: any) => setError(stateError?.message || tr('lit.hub_conversation.conversation_changes_could_not_be', 'Conversation changes could not be saved.')))
  }

  const addResource = (resource: Resource) => {
    const advisorResource = asAdvisorResource(resource)
    introducedResourceUuidsRef.current.add(resource.resource_uuid)
    const nextContext = addHubContextResource(contextResources, advisorResource)
    setContextResources(nextContext)
    setPendingResources((current) => addHubContextResource(current, advisorResource))
    setLibraryOpen(false)
    persistState(messages, nextContext)
  }

  // Work handed to the coach from the page: a message to send, a thread to resume, a resource to talk about.
  useEffect(() => {
    if (!intent || !accessToken || !org?.id || !memory.loaded) return
    onIntentConsumed()
    if (intent.room) {
      const key = intent.room
      endingSession(() => { resetChat(); coach.openRoom(key) })
    }
    if (intent.conversation && intent.conversation !== conversationUuid) void openConversation(intent.conversation)
    if (intent.resource) {
      const uuid = intent.resource.startsWith('resource_') ? intent.resource : `resource_${intent.resource}`
      getResource(uuid, accessToken).then(addResource).catch((loadError: any) => setError(loadError?.message || tr('lit.hub_conversation.this_resource_is_not_available', 'This resource is not available.')))
    }
    if (intent.starter) {
      const starter = intent.starter
      endingSession(() => {
        resetChat(); coach.startFrom(intent.from || null)
        starterRef.current = starter
        messageSequenceRef.current += 1
        setMessages([{ id: `opener-${messageSequenceRef.current}`, role: 'assistant', content: starter.opener, createdAt: new Date().toISOString() }])
        window.requestAnimationFrame(() => composerRef.current?.focus())
      })
    } else if (intent.prompt?.trim()) {
      const { prompt: content, from } = intent
      const ask = () => { pendingSubmissionRef.current = { content, preserveDraft: true, allowHidden: true }; window.requestAnimationFrame(() => composerRef.current?.submit()) }
      // Asked from a context (a plan's step): a new chat about it, not a turn in whatever chat was open (CN-75).
      if (from) endingSession(() => { resetChat(); coach.openRoom(null); coach.startFrom(from); ask() })
      else ask()
    } else window.requestAnimationFrame(() => composerRef.current?.focus())
  }, [intent, accessToken, org?.id, memory.loaded]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const area = scrollRef.current
    if (area) area.scrollTo({ top: area.scrollHeight, behavior: 'smooth' })
  }, [messages, sending, pendingResources, libraryOpen])

  // Ending Coach's session with suggestions still waiting asks first; what to do once the learner agrees.
  const [pendingEnd, setPendingEnd] = useState<null | (() => void)>(null)
  const endingSession = (then: () => void) => {
    const run = hub?.editRun
    if (run?.status === 'active' && unreviewedSuggestions(run)) setPendingEnd(() => then)
    else then()
  }

  const resetChat = () => {
    // Clearing the chat ends its session on the server too; suggestions stay on the goal.
    const run = hub?.editRun
    if (run?.status === 'active' && accessToken && org?.id) void concludeHubEditRun(org.id, run.run_uuid, 'cancelled', accessToken).catch(() => undefined)
    // A conversation still loading (a resumed one) must not land over the new chat.
    loadSequence.current += 1
    setConversationLoading(false)
    setMessages([]); setConversationUuid(null); setConversationTitle(''); setContextResources([]); setPendingResources([]); setTrayUuid(null); coach.setChatTags([]); coach.startFrom(null)
    introducedResourceUuidsRef.current.clear()
    setDraft(''); setError('')
    starterRef.current = null
    rememberConversation(null)
    hub?.setEditRun(null); hub?.setEditOperations([]); hub?.setEditReviewItems([]); hub?.clearEditContinuations(hub.editRun?.run_uuid)
  }

  const endSeen = useRef(endSignal)
  useEffect(() => { if (endSignal !== endSeen.current) { endSeen.current = endSignal; resetChat() } }, [endSignal]) // eslint-disable-line react-hooks/exhaustive-deps

  const inspectSearchResource = (groupId: string, resource: Resource) => {
    const advisorResource = asAdvisorResource(resource)
    introducedResourceUuidsRef.current.add(resource.resource_uuid)
    const nextContext = addHubContextResource(contextResources, advisorResource)
    const nextMessages = messages.map((message) => message.id === groupId ? { ...message, resources: addHubContextResource(message.resources || [], advisorResource) } : message)
    setContextResources(nextContext); setMessages(nextMessages); setTrayUuid(resource.resource_uuid)
    persistState(nextMessages, nextContext)
  }

  const openTrayAt = (resource: HubAdvisorResource) => {
    if (!inChat.has(resource.resource_uuid)) {
      const nextContext = addHubContextResource(contextResources, resource)
      setContextResources(nextContext)
      persistState(messages, nextContext)
      toast.success(tr('coach.hub_conversation.added_back_to_this_chat', 'Added back to this chat'))
    }
    setTrayUuid(resource.resource_uuid)
  }

  const removeFromChat = (resource: HubAdvisorResource) => {
    const previous = contextResources
    const { resources: nextContext, nextActiveUuid } = removeHubContextResource(previous, resource.resource_uuid)
    setContextResources(nextContext)
    setPendingResources((current) => current.filter((item) => item.resource_uuid !== resource.resource_uuid))
    setTrayUuid(nextActiveUuid)
    persistState(messages, nextContext)
    toast((item) => <span className="flex items-center gap-3 text-sm">{tr('coach.hub_conversation.removed_from_this_chat', 'Removed from this chat')}<button type="button" className="font-semibold underline underline-offset-4" onClick={() => { toast.dismiss(item.id); setContextResources(previous); setMessages((current) => { persistState(current, previous); return current }) }}>{tr('coach.hub_conversation.undo', 'Undo')}</button></span>, { duration: 5000 })
  }

  const pageSurface = () => ({
    ...(hub?.surface?.hint || { surface: 'unsupported' as const }),
    page_path: `${window.location.pathname}${window.location.search}`,
    page_title: pageTitle?.title || document.title,
  })

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    // A new chat sent from a room starts tagged with it (CN-71), or with the context it was started from (CN-75).
    const newChatContexts = coach.newChatTags(conversationUuid), startedFrom = coach.newChatStart(conversationUuid)
    const pending = pendingSubmissionRef.current
    pendingSubmissionRef.current = null
    const content = (pending?.content || draft).trim()
    if (!content || !accessToken || !org?.id || sending || conversationLoading || (!active && !pending?.allowHidden)) return
    const previousMessages = messages
    const starter = conversationUuid ? null : starterRef.current
    // With a starter, the API puts the page's context and Coach's first line ahead of this reply.
    let history: HubAdvisorMessage[] = starter ? [] : hubAdvisorHistory(messages)
    while (history.length >= 2 && history.reduce((sum, item) => sum + item.content.length, 0) + content.length > 7_500) history = history.slice(2)
    if (!conversationUuid) {
      const normalized = content.replace(/\s+/g, ' ').trim()
      setConversationTitle(normalized.length <= 80 ? normalized : `${normalized.slice(0, 77).trimEnd()}…`)
    }
    messageSequenceRef.current += 1
    const submittedResources = pendingResources
    const userMessage = (id: string, createdAt?: string, extra: Partial<HubConversationMessage> = {}): HubConversationMessage => ({ id, role: 'user', content, resources: submittedResources, resourceLabel: submittedResources.length ? 'You added' : undefined, createdAt, ...extra })
    setMessages((current) => [...current, userMessage(`user-${messageSequenceRef.current}`)])
    setPendingResources([])
    if (!pending?.preserveDraft) setDraft('')
    setError('')
    setSendingNote(pending?.allowHidden ? tr('coach.hub_conversation.thinking', 'Thinking…') : tr('coach.hub_conversation.got_it_thinking', 'Got it. Let me think that through…'))
    setSending(true)
    const controller = new AbortController()
    advisorAbortRef.current = controller
    const restore = () => {
      setMessages(previousMessages)
      setPendingResources(submittedResources)
      if (!pending?.preserveDraft) setDraft((current) => restoreSubmittedDraft(current, content))
    }
    let sentTo: string | undefined
    try {
      if (!starter && inferHubResponseKind(content) === 'search') {
        const persisted = await recordHubSearch(org.id, content, accessToken, {
          conversationUuid: conversationUuid || undefined, resourceUuids: contextResources.map((resource) => resource.resource_uuid),
          learnerResourceUuids: submittedResources.map((resource) => resource.resource_uuid), surface: pageSurface(), signal: controller.signal,
          contexts: newChatContexts, startedFrom,
        })
        if (!alive.current) return
        setMessages([...previousMessages,
          userMessage(persisted.user_message_uuid, persisted.user_message_created_at, { page_context: persisted.page_context }),
          { id: persisted.assistant_message_uuid, role: 'assistant', content: '', searchQuery: content, createdAt: persisted.assistant_message_created_at, page_context: persisted.page_context },
        ])
        setConversationUuid(persisted.conversation_uuid); setConversationTitle(persisted.title); rememberConversation(persisted.conversation_uuid); sentTo = persisted.conversation_uuid
      } else {
        const response = await askHubAdvisor(org.id, [...history, { role: 'user', content }], accessToken, contextResources.map((resource) => resource.resource_uuid), conversationUuid || undefined, submittedResources.map((resource) => resource.resource_uuid), pageSurface(), controller.signal, starter || undefined, newChatContexts, startedFrom)
        if (!alive.current) return
        if (starter && starterRef.current === starter) starterRef.current = null
        const transcriptResources = newHubTranscriptResources(introducedResourceUuidsRef.current, response.resources)
        transcriptResources.forEach((resource) => introducedResourceUuidsRef.current.add(resource.resource_uuid))
        setMessages([...previousMessages,
          userMessage(response.user_message_uuid, response.user_message_created_at, { memories: response.memory_changes, page_context: response.page_context }),
          { id: response.assistant_message_uuid, role: 'assistant', content: response.answer, resources: transcriptResources, resourceLabel: transcriptResources.length ? 'Suggested' : undefined, createdAt: response.assistant_message_created_at, memories: response.memories_used, page_context: response.page_context, suggestedActions: response.suggested_actions, questions: response.questions, goal_draft: response.goal_draft, emote: response.emote, followUps: response.follow_ups },
        ])
        setContextResources((current) => addHubContextResources(current, response.resources))
        if (response.memory_pending && accessToken) followMemoryChanges(org.id, response.user_message_uuid, accessToken, (memories) => alive.current && setMessages((current) => current.map((item) => item.id === response.user_message_uuid ? { ...item, memories } : item)))
        hub?.setEditOperations((current) => mergePendingHubEditOperations(current, response.edit_operations || [], response.edit_run || hub.editRun))
        if (response.edit_run) hub?.setEditRun(response.edit_run)
        setConversationUuid(response.conversation_uuid); setConversationTitle(response.title); rememberConversation(response.conversation_uuid); sentTo = response.conversation_uuid
        if (continuationInFlightRef.current) {
          hub?.removeEditContinuation(continuationInFlightRef.current)
          continuationInFlightRef.current = null
        }
      }
      const shown = loadSequence.current; coach.sent(newChatContexts.length > 0, sentTo, startedFrom, () => alive.current && shown === loadSequence.current)  // another chat opened moves it on
      onReply()
      await refreshHistory()
    } catch (requestError: any) {
      if (!alive.current) return
      restore()
      continuationInFlightRef.current = null
      if (requestError?.name !== 'AbortError') setError(inferHubResponseKind(content) === 'search' ? requestError?.message || tr('lit.hub_conversation.the_search_could_not_be', 'The search could not be saved. Your message has been restored.') : advisorErrorMessage(requestError, content))
    } finally {
      advisorAbortRef.current = null
      setSending(false)
    }
  }

  // Events from the page (saving or cancelling Coach's proposals) continue the editing session.
  useEffect(() => {
    const continuation = hub?.editContinuations.find((item) => item.conversationUuid === conversationUuid && item.runUuid === hub.editRun?.run_uuid)
    if (!continuation || !accessToken || !org?.id || !conversationUuid || sending || conversationLoading || attemptedContinuationsRef.current.has(continuation.id)) return
    attemptedContinuationsRef.current.add(continuation.id)
    continuationInFlightRef.current = continuation.id
    pendingSubmissionRef.current = { content: continuation.content, preserveDraft: true, allowHidden: true }
    window.requestAnimationFrame(() => composerRef.current?.submit())
  }, [accessToken, conversationLoading, conversationUuid, org?.id, sending, hub?.editContinuations, hub?.editRun?.run_uuid])

  const activateSuggestedAction = async (messageId: string, action: HubSuggestedAction, mode: 'navigate' | 'edit') => {
    if (!accessToken || !org?.id || !conversationUuid || sending) return
    setError('')
    try {
      const resolved = await resolveHubSuggestedAction(org.id, conversationUuid, messageId, action.action_id, accessToken, mode)
      if (resolved.edit_run) hub?.setEditRun(resolved.edit_run)
      router.push(getUriWithOrg(orgslug, resolved.route))
      // A session already running on that goal lives in its own conversation: pick it up there.
      if (resolved.edit_run && resolved.edit_run.conversation_uuid !== conversationUuid) { void openConversation(resolved.edit_run.conversation_uuid); return }
      if (mode === 'edit' && resolved.edit_run && !automaticallyStartedRunsRef.current.has(resolved.edit_run.run_uuid)) {
        automaticallyStartedRunsRef.current.add(resolved.edit_run.run_uuid)
        pendingSubmissionRef.current = { content: tr('lit.hub_conversation.let_s_plan_this_goal', 'Let’s plan this goal together.'), preserveDraft: true }
        window.requestAnimationFrame(() => composerRef.current?.submit())
      } else if (window.matchMedia('(max-width: 767px)').matches) hub?.tuck()
    } catch (actionError: any) {
      setError(actionError?.message || tr('lit.hub_conversation.that_suggested_destination_is_no', 'That suggested destination is no longer available.'))
    }
  }

  // The learner answers Coach's questions; the answers go back to Coach as their next message.
  const answerQuestions = async (messageId: string, answers: HubQuestionAnswer[]) => {
    if (!accessToken || !org?.id || sending) return
    setError('')
    try {
      const result = await answerHubQuestions(org.id, messageId, answers, accessToken)
      setMessages((current) => current.map((message) => message.id === messageId ? { ...message, questions: result.questions } : message))
      pendingSubmissionRef.current = { content: result.content, preserveDraft: true, allowHidden: true }
      window.requestAnimationFrame(() => composerRef.current?.submit())
    } catch (answerError: any) {
      setError(answerError?.message || tr('lit.hub_conversation.your_answers_could_not_be', 'Your answers could not be sent.'))
    }
  }

  const renameConversation = async (uuid: string, title: string) => {
    if (!accessToken || !org?.id) return
    try {
      const updated = await renameHubConversation(org.id, uuid, title, accessToken)
      setConversations((current) => current.map((item) => item.conversation_uuid === uuid ? { ...item, title: updated.title, updated_at: new Date().toISOString() } : item))
      if (conversationUuid === uuid) setConversationTitle(updated.title)
    } catch (renameError: any) {
      setError(renameError?.message || tr('lit.hub_conversation.this_conversation_could_not_be_2', 'This conversation could not be renamed.'))
      throw renameError
    }
  }

  const archiveConversation = async () => {
    const uuid = conversationUuid
    if (!uuid || !accessToken || !org?.id) return
    try {
      await stateSaveQueueRef.current.catch(() => undefined)
      await archiveHubConversation(org.id, uuid, accessToken)
      setConversations((current) => current.filter((item) => item.conversation_uuid !== uuid))
      resetChat()
    } catch (archiveError: any) {
      setError(archiveError?.message || tr('lit.hub_conversation.this_conversation_could_not_be_3', 'This conversation could not be archived.'))
    }
  }

  const busy = sending || conversationLoading
  const pick = (content: string) => { pendingSubmissionRef.current = { content, preserveDraft: true }; composerRef.current?.submit() }
  // On a goal, Coach's notes on it show as cards: before anything else, or after the conversation.
  const noteGoal = hub?.surface?.hint.surface === 'goal' ? hub.surface.hint.entity_id : undefined
  const notes = noteGoal ? <CoachNoteCards goalUuid={noteGoal} orgslug={orgslug} token={accessToken} disabled={busy} onAsk={(prompt, note) => { if (!conversationUuid) coach.startFrom(planContext(note.goal_uuid)); pick(prompt) }} /> : null
  // The memory choice scrolls with the conversation instead of docking over it: on a phone the docked
  // card covered Coach's answer until it was answered (FEED-239).
  const memoryNotice = memory.visible ? <HubMemoryNotice orgslug={orgslug} enabled={memory.enabled} saving={memory.saving} onSave={memory.onSave}
    onDismiss={() => void memory.onDismiss()} onLearnMore={(href) => { void memory.onDismiss().finally(() => window.location.assign(href)) }} /> : null
  return <div className="relative h-full min-h-0 w-full overflow-hidden" aria-label={tr('coach.hub_conversation.coach_conversation', 'Coach conversation')}>
    <h1 className="sr-only">{conversationTitle || tr('coach.hub_shell.coach', 'Coach')}</h1>
    <HubHeader
      conversationUuid={conversationUuid} conversationStarted={conversationStarted} title={conversationTitle} conversations={conversations}
      loading={historyLoading} disabled={busy} onHistoryOpen={refreshHistory} onNew={() => endingSession(resetChat)} onSelect={openConversation}
      onOpenResources={(uuid) => void openConversation(uuid, true)}
      onRename={(title) => conversationUuid ? renameConversation(conversationUuid, title) : Promise.resolve()}
      onArchive={archiveConversation} face={coachFace(sending, error, messages)} editRun={hub?.editRun}
      onOpenMemories={() => {
        // Settings scrolls itself to the memory section; Next's scroll-to-top undid that on a phone.
        router.push(getUriWithOrg(orgslug, routePaths.owner.account.memory()), { scroll: false })
        if (window.matchMedia('(max-width: 767px)').matches) hub?.tuck()
      }}
      onStopEditing={() => endingSession(() => void editing.stop())} onUpdateEditGoal={editing.updateGoal}
      onTuck={() => hub?.tuck()} onEnd={() => endingSession(() => hub?.end())}
    />
    <EndSessionDialog open={Boolean(pendingEnd)} unreviewed={unreviewedSuggestions(hub?.editRun || null)} keepLabel={tr('lit.hub_conversation.keep_the_session', 'Keep the session')}
      onEnd={() => { const then = pendingEnd; setPendingEnd(null); then?.() }} onKeep={() => setPendingEnd(null)} />
    <div ref={scrollRef} className={`scrollbar-subtle absolute inset-x-0 bottom-0 overflow-y-auto overscroll-contain scroll-smooth ${hub?.editRun?.status === 'active' ? 'top-[5.25rem]' : 'top-14'}`}>
      <div className="min-h-full w-full px-3 pt-4 sm:px-4" style={{ paddingBottom: Math.max(composerHeight + 88 + (libraryOpen ? 290 : 0) + (hub?.editReviewItems.length ? 58 : 0), overlayHeight + 40) }}>
        <div className="space-y-6" aria-live="polite" aria-busy={busy}>
          {coach.barContext ? <CoachRoomBar context={coach.barContext} chatTitle={conversationStarted ? conversationTitle || tr('coach.room.new_chat', 'New chat') : null} chatCount={coach.roomChatCount}
            onBack={() => endingSession(() => { resetChat(); coach.openRoom(null) })} onAllChats={() => endingSession(resetChat)} /> : null}
          {conversationUuid ? <ChatTags orgId={org?.id} token={accessToken} tags={coach.chatTags} disabled={busy} onChange={(keys) => coach.saveTags(conversationUuid, keys, () => alive.current)} /> : null}
          {!conversationStarted && coach.roomKey ? <CoachRoom orgId={org?.id} token={accessToken} contextKey={coach.roomKey} disabled={busy} refreshKey={coach.refresh} onOpenChat={(uuid) => void openConversation(uuid)} onLoaded={coach.roomLoaded} /> : null}
          {!conversationStarted && !coach.roomKey ? <>{memoryNotice}{notes}<HubHome orgslug={orgslug} orgId={org?.id} token={accessToken} disabled={busy} roomsRefresh={coach.refresh} onOpenRoom={(context) => coach.openRoom(context.key, context)} onSelect={openConversation} onPick={pick} /></> : null}
          {conversationLoading ? <div className="py-16 text-center text-sm text-muted-foreground" role="status">{tr('coach.hub_conversation.loading_conversation', 'Loading conversation…')}</div> : null}
          <HubThread
            messages={messages} timelineSlots={timelineSlots} editRun={hub?.editRun || null} editObjects={hub?.editRun?.objects || []}
            pendingReviewCount={hub?.editReviewItems.length || 0} pendingResources={pendingResources} inChat={inChat}
            orgId={org?.id} orgUuid={org?.org_uuid} accessToken={accessToken} sending={sending}
            narratedConclusionMessageId={editing.narratedConclusionMessageId} restoreOfferMessageId={editing.restoreOfferMessageId}
            onOpenResource={openTrayAt} onInspectSearchResource={inspectSearchResource} onActivateAction={activateSuggestedAction} onAnswer={answerQuestions}
            onPoint={editing.pointTo} onFinish={() => void editing.finish()} onRestore={() => void editing.restore()} onFollowUp={(content) => { pendingSubmissionRef.current = { content, preserveDraft: true }; composerRef.current?.submit() }}
          />
          {sending ? <div className="flex items-center gap-2 text-sm text-muted-foreground" role="status"><span className="inline-flex gap-1" aria-hidden="true"><span className="size-1.5 animate-pulse rounded-full bg-current" /><span className="size-1.5 animate-pulse rounded-full bg-current [animation-delay:150ms]" /><span className="size-1.5 animate-pulse rounded-full bg-current [animation-delay:300ms]" /></span>{sendingNote || tr('coach.hub_conversation.thinking', 'Thinking…')}</div> : null}
          {conversationStarted ? memoryNotice : null}
          {conversationStarted && !conversationLoading ? notes : null}
          {error ? <HubReplyError message={error} onRetry={() => { if (!draft.trim()) pendingSubmissionRef.current = { content: failedReplyContent(), preserveDraft: true }; composerRef.current?.submit() }} /> : null}
        </div>
      </div>
    </div>
    <HubComposer
      ref={composerRef} orgslug={orgslug} orgId={org?.id} accessToken={accessToken} draft={draft} setDraft={setDraft} onSubmit={submit}
      onStop={() => advisorAbortRef.current?.abort()} sending={sending} loading={conversationLoading} onHeightChange={setComposerHeight} onOverlayHeightChange={setOverlayHeight}
      reviewItems={hub?.editReviewItems || []} onReview={editing.pointTo} conversationStarted={conversationStarted}
      placeholder={conversationStarted ? undefined : coach.placeholder}
      contextResources={contextResources} onOpenTray={() => setTrayUuid(contextResources.at(-1)?.resource_uuid ?? null)}
      libraryOpen={libraryOpen} setLibraryOpen={setLibraryOpen} onAddResource={addResource}
      onBrowse={() => { router.push(getUriWithOrg(orgslug, '/discover?type=resources')); if (window.matchMedia('(max-width: 767px)').matches) hub?.tuck() }}
    />
    {trayUuid ? <HubResourceTray resources={contextResources} activeUuid={trayUuid} orgslug={orgslug} onActiveChange={setTrayUuid} onRemove={removeFromChat} onClose={() => setTrayUuid(null)} /> : null}
  </div>
}
