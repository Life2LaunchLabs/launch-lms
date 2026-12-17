'use client'

import { ArrowRight } from 'lucide-react'
import { Button } from '@components/ui/button'
import type { HubAdvisorMessage, HubAdvisorResource, HubEditObjectState, HubMemory, HubSuggestedAction } from '@services/hub/advisor'
import type { Resource } from '@services/resources/resources'
import HubResourceCarousel from '../resources/HubResourceContext'
import HubQuickSearch from './HubQuickSearch'
import HubMessageMicroBar from './HubMessageMicroBar'
import SandboxReplyDetails from '@components/CoachSandbox/SandboxReplyDetails'
import HubMemoryChangeCard, { correctedMemories } from './HubMemoryChangeCard'
import HubGoalDraftCard from './HubGoalDraftCard'
import { CoachFollowUpChip } from '../library/CoachFollowUpChip'
import QuestionSet from '@components/Questions/QuestionSet'
import type { HubQuestionAnswer } from '@services/hub/questions'
import { AssistantResponse, HubSuggestedActions } from './HubMessageParts'
import { HubEditActivity, HubLearnerSessionEvent, HubSessionBoundary, sessionEventLabel, type HubRunTimelineEntry } from './editRunTimeline'

import HubStepChangeCards from './HubStepChangeCards'
import { tr } from '@/lib/tr'
export type HubConversationMessage = HubAdvisorMessage & {
  id: string
  resourceLabel?: 'You added' | 'Suggested'
  searchQuery?: string
  createdAt?: string
  memories?: HubMemory[]
  suggestedActions?: HubSuggestedAction[]
  /** Up to three replies the learner can tap instead of typing, under Coach's latest answer (CH-32). */
  followUps?: string[]
}

type HubThreadProps = {
  messages: HubConversationMessage[]
  timelineSlots: Map<number, HubRunTimelineEntry[]>
  editRun: any
  editObjects: HubEditObjectState[]
  pendingReviewCount: number
  pendingResources: HubAdvisorResource[]
  inChat: Set<string>
  orgId?: number
  orgUuid?: string
  accessToken?: string
  sending: boolean
  narratedConclusionMessageId: string
  restoreOfferMessageId: string
  /* eslint-disable no-unused-vars */
  onOpenResource: (resource: HubAdvisorResource) => void
  onInspectSearchResource: (messageId: string, resource: Resource) => void
  onActivateAction: (messageId: string, action: HubSuggestedAction, mode: 'navigate' | 'edit') => Promise<void>
  onAnswer: (messageId: string, answers: HubQuestionAnswer[]) => Promise<void>
  onPoint: (targetId: string) => void
  onFollowUp?: (content: string) => void
  /* eslint-enable no-unused-vars */
  onFinish: () => void
  onRestore: () => void
}

/** The conversation itself: messages, Coach's suggestions and resources, and the editing session woven in. */
export default function HubThread({ messages, timelineSlots, editRun, editObjects, pendingReviewCount, pendingResources, inChat, orgId, orgUuid, accessToken, sending, narratedConclusionMessageId, restoreOfferMessageId, onOpenResource, onInspectSearchResource, onActivateAction, onAnswer, onPoint, onFollowUp, onFinish, onRestore }: HubThreadProps) {
  const timeline = (slot: number) => (timelineSlots.get(slot) || []).map((entry) => entry.kind === 'agent'
    ? <div key={entry.id} className="space-y-2"><HubEditActivity events={entry.events} objects={editObjects} onPoint={onPoint} onFinish={onFinish} pendingReviewCount={pendingReviewCount} />
      <HubStepChangeCards events={entry.events} run={editRun} token={accessToken} /></div>
    : entry.kind === 'boundary'
      ? <HubSessionBoundary key={entry.id} event={entry.events[0]} run={editRun} onRestore={onRestore} />
      : <HubLearnerSessionEvent key={entry.id} events={entry.events} onPoint={onPoint} />)
  const microBar = (message: HubConversationMessage, content = message.content) => accessToken && orgId
    ? <div key={`memories:${message.memories?.length ?? 0}`} className="contents">
      <HubMessageMicroBar role={message.role === 'user' ? 'user' : 'assistant'} content={content} createdAt={message.createdAt} memories={message.memories} pageContext={message.page_context} orgId={orgId} accessToken={accessToken} reportableId={message.role === 'assistant' && !message.searchQuery ? message.id : undefined} />
      {message.role === 'assistant' ? <SandboxReplyDetails messageId={message.id} /> : null}
    </div>
    : null
  const carousel = (message: HubConversationMessage) => <HubResourceCarousel resources={message.resources || []} inChat={inChat} label={message.resourceLabel === 'Suggested' ? tr('coach.hub_thread.coach_suggested', 'Coach suggested') : message.resourceLabel ? tr('coach.hub_thread.you_added', 'You added') : undefined} onOpen={onOpenResource} />

  // Only the latest goal draft in the chat can be added or changed (CH-62); a question's choices are tapped like follow-ups (CH-61).
  const latestDraft = [...messages].reverse().find((message) => message.goal_draft?.kind === 'draft')?.id
  const chips = (message: HubConversationMessage) => message.followUps?.length ? message.followUps : message.goal_draft?.kind === 'question' ? message.goal_draft.choices || [] : []

  return <>
    {messages.map((message, index) => <div key={`timeline:${message.id}`} className="contents">
      {timeline(index)}
      {message.role === 'user' ? sessionEventLabel(message.content) ? null : <div className="group/message space-y-1.5">
        {carousel(message)}
        <div className="flex justify-end"><div className="hub-user-message max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md px-4 py-2.5 text-sm leading-6 text-foreground">{message.content}</div></div>
        {microBar(message)}
      </div> : <div className="group/message space-y-1.5">
        {message.searchQuery ? <div className="space-y-1.5">
          <HubQuickSearch orgId={orgId} orgUUID={orgUuid} query={message.searchQuery} resourceFilters={{}} selectedResourceUuids={(message.resources || []).map((resource) => resource.resource_uuid)} onSelectResource={(resource) => onInspectSearchResource(message.id, resource)} />
          {microBar(message, `Resource search results for ${message.searchQuery}`)}
        </div> : <>
          <AssistantResponse content={message.content} />
          {/* What the learner's message corrected in Coach's memory, under Coach's answer to it (CH-43). */}
          {orgId && accessToken && messages[index - 1]?.role === 'user' ? correctedMemories(messages[index - 1].memories).map((memory) => <HubMemoryChangeCard key={`${memory.memory_uuid}:${memory.version}`} memory={memory} orgId={orgId} accessToken={accessToken} />) : null}
          <QuestionSet questions={message.questions || []} disabled={sending} onSubmit={(answers) => onAnswer(message.id, answers)} />
          {message.goal_draft?.kind === 'draft' && orgId && accessToken ? <HubGoalDraftCard key={message.goal_draft.draft_uuid} draft={message.goal_draft} orgId={orgId} accessToken={accessToken} current={message.id === latestDraft} disabled={sending} onSay={index === messages.length - 1 ? onFollowUp : undefined} /> : null}
          <HubSuggestedActions actions={message.suggestedActions || []} disabled={sending} onActivate={(action, mode) => onActivateAction(message.id, action, mode)} />
          {onFollowUp && !sending && index === messages.length - 1 && chips(message).length ? <div className="flex flex-wrap gap-2 pt-1" role="group" aria-label={tr('coach.follow_ups', 'Things you could say next')}>{chips(message).slice(0, 4).map((label) => <CoachFollowUpChip key={label} label={label} onClick={() => onFollowUp(label)} />)}</div> : null}
          {message.id === narratedConclusionMessageId ? <Button type="button" size="sm" className="mt-2 h-8 text-xs" onClick={onFinish}>{tr('coach.edit_run_timeline.finish_session', 'Finish session')}</Button> : null}
          {message.id === restoreOfferMessageId ? <Button type="button" size="sm" className="mt-2 h-8 gap-1.5 text-xs" onClick={onRestore}>{tr('coach.hub_thread.continue_focused_session', 'Continue focused session')}<ArrowRight size={13} /></Button> : null}
          {microBar(message)}
          {carousel(message)}
        </>}
      </div>}
    </div>)}
    {timeline(messages.length)}
    <HubResourceCarousel resources={pendingResources} inChat={inChat} label={tr('coach.hub_thread.you_added', 'You added')} onOpen={onOpenResource} />
  </>
}
