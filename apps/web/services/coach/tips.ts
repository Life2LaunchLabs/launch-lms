import { getAPIUrl } from '@services/config/config'
import { RequestBodyWithAuthHeader, errorHandling, swrFetcher } from '@services/utils/ts/requests'

/** First-time tips from Coach the learner dismissed (CH-24). They never come back, on any device. */
export type CoachTipsState = { dismissed: string[] }

export const coachTipsKey = () => `${getAPIUrl()}users/me/coach-tips`

export const coachTipsApi = {
  mine: (token: string): Promise<CoachTipsState> => swrFetcher(coachTipsKey(), token),
  dismiss: async (key: string, token: string): Promise<CoachTipsState> => errorHandling(await fetch(`${coachTipsKey()}/${encodeURIComponent(key)}/dismiss`, RequestBodyWithAuthHeader('POST', null, null, token))),
}
