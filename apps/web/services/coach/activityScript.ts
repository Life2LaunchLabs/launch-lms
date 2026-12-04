import { getAPIUrl } from '@services/config/config'
import { RequestBodyWithAuthHeader, errorHandling } from '@services/utils/ts/requests'

/** The question card types an Ask beat can use (CH-78), in the order the builder offers them. */
export const CARD_TYPES = ['pick_one', 'pick_some', 'sort', 'scale', 'match', 'blanks', 'picture', 'own_words'] as const
export type CardType = (typeof CARD_TYPES)[number]

/** The faces a moment can show: the four Coach uses in replies. */
export type MomentFace = 'idle' | 'talk' | 'curious' | 'cheer'

export type QuickReply = { label: string; moves_on: boolean }
export type BeatMedia = { kind: 'picture' | 'video'; url: string; alt?: string }

export type QuestionCardSpec = {
  type: CardType
  choices: string[]
  max_picks: number | null
  scale: { steps: number; low: string; high: string } | null
  pairs: { left: string; right: string }[]
  sentence: string
  words: string[]
  length: 'word' | 'sentence' | 'paragraph'
  keeps: 'words' | 'short'
  ask_again: boolean
  coach_can_fill: boolean
  own_options: boolean
  reacts: boolean
  /** Scale: what Coach asks after the rating; empty asks nothing. Its answer is an answer of its own. */
  comment: string
}

type BeatBase = { id: string; title: string }
export type MomentBeat = BeatBase & { kind: 'moment'; moment: 'start' | 'celebrate' | 'end'; style: 'plain' | 'coach'; heading: string; says: string; button: string; face: MomentFace }
export type TeachBeat = BeatBase & { kind: 'teach'; lines: string[]; media: BeatMedia | null; lines_after: string[]; background: string; quick_replies: QuickReply[]; moves_on_when_lands: boolean }
export type AskBeat = BeatBase & { kind: 'ask'; lines: string[]; card: QuestionCardSpec; lines_after: string[] }
export type ScriptBeat = MomentBeat | TeachBeat | AskBeat

export type CoachStyle = {
  brief: string
  side_questions: 'brief_return' | 'answer_fully' | 'later'
  cheers: 'none' | 'at_most_one' | 'often'
  quiet: 'nudge_once' | 'wait'
  draws_on: { name_school: boolean; plan_answers: boolean; told_before: boolean }
}

/** The looks a result section can take (CH-87). */
export type ResultLook = 'chips' | 'words' | 'gauge' | 'number' | 'bars'
/** What kind of answer: a card type, or a scale's comment. */
export type AnswerType = CardType | 'comment'
/** A section of the result card (CH-86): one answer, by its id, in a look, with an optional quote of another answer. */
export type ResultSection = { id: string; label: string; answer: string; look: ResultLook; quote: string | null }
export type ResultCardSpec = { title: string; sections: ResultSection[] }
/** A learner's answer to a card: picks, an order, a rating, matches or blanks by slot, or their words. */
export type AnswerValue = string | string[] | number | Record<string, string>

export type CoachScript = { beats: ScriptBeat[]; coach: CoachStyle; result: ResultCardSpec }
/** An answer the script asks for, named by its question (CH-83). A scale's comment is `<beat id>:comment`. */
export type ScriptAnswer = { beat_id: string; question: string; type: AnswerType }

export type CoachActivityDraft = {
  activity_uuid: string
  title: string
  update_date: string
  template: { template_uuid: string; title: string; org_id: number }
  script: CoachScript
  answers: ScriptAnswer[]
}

const scriptUrl = (orgId: number, activityUuid: string) => `${getAPIUrl()}coach/activities/${encodeURIComponent(activityUuid)}/script?org_id=${encodeURIComponent(orgId)}`

export async function getCoachActivityScript(orgId: number, activityUuid: string, accessToken: string): Promise<CoachActivityDraft> {
  const response = await fetch(scriptUrl(orgId, activityUuid), RequestBodyWithAuthHeader('GET', null, null, accessToken))
  if (!response.ok) return errorHandling(response)
  return response.json()
}

/** Saves the draft's script and name; learners get it when the plan is published. */
export async function saveCoachActivityScript(orgId: number, activityUuid: string, body: { script: CoachScript; title?: string }, accessToken: string): Promise<CoachActivityDraft> {
  const response = await fetch(scriptUrl(orgId, activityUuid), RequestBodyWithAuthHeader('PUT', body, null, accessToken))
  if (!response.ok) return errorHandling(response)
  return response.json()
}
