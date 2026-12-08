import { lifeUrl } from './life'
import { RequestBodyWithAuthHeader, errorHandling } from '@services/utils/ts/requests'

/** The five threshold sections, in order (TR-02). Each title is its method term (CASVE). */
export type ThresholdSection = 'communication' | 'analysis' | 'synthesis' | 'valuing' | 'execution'

export type Mood = 'worried' | 'unsure' | 'okay' | 'hopeful' | 'excited'

/** A check-in: a mood on a day, with a short note if the learner wanted one (TR-06). */
export interface ThresholdCheckIn { id: string; mood: Mood; note: string; on: string }
/** A resource or an insight attached to an answer (TR-07). */
export interface Attached { kind: 'resource' | 'insight'; key: string; title: string }
export interface ThresholdQuestion { id: string; text: string; answer: string; attached?: Attached | null; suggested: boolean; added: string }
/** Something the current phase is still missing, asked as a question until it's filled in (TR-08). */
export interface PhaseAsk { key: 'budget' | 'living' | 'place' | 'activities'; text: string }
export interface ThresholdOption { id: string; title: string; rank?: number | null; set_aside?: string | null }
export interface ThresholdGoal { goal_uuid: string; option?: string | null; flagged: boolean }

/** A phase's threshold: the change out of it into the next phase (PL-13). */
export interface Threshold {
  phase_id: string
  phase_title: string
  check_ins: ThresholdCheckIn[]
  questions: ThresholdQuestion[]
  unlocked: ThresholdSection[]
  /** The furthest open section. */
  section: ThresholdSection
  next: ThresholdSection | null
  can_unlock: boolean
  explained: string[]
  options: ThresholdOption[]
  choice: string | null
  backup: string | null
  chosen_on: string | null
  goals: ThresholdGoal[]
  look_back: string
  celebrated: boolean
  from_phase: PhaseAsk[]
  /** Only on the learner's own threshold. */
  suggested?: { key: string; text: string }[]
  /** The comparison at the fork (PL-14): the values the learner weighs options by, and by option id how each fits
   *  them, their notes and what it takes to get in (TR-21, TR-22). */
  values: string[]
  ratings: Record<string, Record<string, Fit>>
  notes: Record<string, string>
  getting_in: Record<string, string>
  /** Only on the learner's own threshold: what the comparison may use about them (their portfolio values and pathway). */
  me?: { values: string[]; pathway: Pathway | null }
}
export type Fit = 'fits' | 'partly' | 'not'
export type Pathway = 'care' | 'create' | 'build' | 'explore'

const base = (phaseId: string, path = '') => lifeUrl(`/plan/thresholds/${encodeURIComponent(phaseId)}${path}`)
export const thresholdKey = (phaseId: string) => base(phaseId)
export const thresholdMarkersKey = () => lifeUrl('/plan/thresholds')

async function call<T = Threshold>(url: string, token?: string, method = 'GET', body: any = null): Promise<T> {
  return errorHandling(await fetch(url, RequestBodyWithAuthHeader(method, body, null, token)))
}

export const thresholdApi = {
  get: (phaseId: string, token?: string) => call(base(phaseId), token),
  shared: (userUuid: string, phaseId: string, token?: string) => call(lifeUrl(`/shared/${encodeURIComponent(userUuid)}/thresholds/${encodeURIComponent(phaseId)}`), token),
  /** The section each of the learner's thresholds is in, by phase id, for the map's branch markers (TR-20). */
  markers: (token?: string) => call<{ sections: Record<string, ThresholdSection> }>(thresholdMarkersKey(), token),
  checkIn: (phaseId: string, mood: Mood, note: string, token?: string) => call(base(phaseId, '/check-ins'), token, 'POST', { mood, note }),
  addQuestion: (phaseId: string, text: string, suggested: boolean, token?: string) => call(base(phaseId, '/questions'), token, 'POST', { text, suggested }),
  answer: (phaseId: string, questionId: string, body: { text?: string; answer?: string; attached?: Attached | null; detach?: boolean }, token?: string) =>
    call(base(phaseId, `/questions/${encodeURIComponent(questionId)}`), token, 'PUT', body),
  removeQuestion: (phaseId: string, questionId: string, token?: string) => call(base(phaseId, `/questions/${encodeURIComponent(questionId)}`), token, 'DELETE'),
  unlock: (phaseId: string, section: ThresholdSection, token?: string) => call(base(phaseId, '/unlock'), token, 'POST', { section }),
  /** TR-16: open straight at Valuing or Execution; the sections before it unlock with it. */
  openAt: (phaseId: string, section: 'valuing' | 'execution', token?: string) => call(base(phaseId, '/open-at'), token, 'POST', { section }),
  explained: (phaseId: string, section: ThresholdSection | 'threshold', token?: string) => call(base(phaseId, '/explained'), token, 'POST', { section }),
  choose: (phaseId: string, choice: string, backup: string | null, token?: string) => call(base(phaseId, '/choice'), token, 'PUT', { choice, backup }),
  setAside: (phaseId: string, option: string, reason: string | null, token?: string) => call(base(phaseId, '/set-aside'), token, 'PUT', { option, reason }),
  addGoal: (phaseId: string, goalUuid: string, option: string | null, token?: string) => call(base(phaseId, '/goals'), token, 'POST', { goal_uuid: goalUuid, option }),
  removeGoal: (phaseId: string, goalUuid: string, token?: string) => call(base(phaseId, `/goals/${encodeURIComponent(goalUuid)}`), token, 'DELETE'),
  lookBack: (phaseId: string, body: { look_back?: string; celebrated?: boolean }, token?: string) => call(base(phaseId, '/look-back'), token, 'PUT', body),
  setValues: (phaseId: string, values: string[], token?: string) => call(base(phaseId, '/values'), token, 'PUT', { values }),
  rate: (phaseId: string, option: string, value: string, fit: Fit | null, token?: string) => call(base(phaseId, '/ratings'), token, 'PUT', { option, value, fit }),
  note: (phaseId: string, option: string, text: string, token?: string) => call(base(phaseId, '/notes'), token, 'PUT', { option, text }),
  gettingIn: (phaseId: string, option: string, text: string, token?: string) => call(base(phaseId, '/getting-in'), token, 'PUT', { option, text }),
}
