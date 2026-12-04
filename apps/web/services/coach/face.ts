import { getAPIUrl } from '@services/config/config'
import { RequestBodyFormWithAuthHeader, RequestBodyWithAuthHeader, errorHandling, swrFetcher } from '@services/utils/ts/requests'

/** The emote names the API uses; the library's CoachEmote is the same list (components/Hub/library/coachFaces.ts). */
type CoachEmote = 'idle' | 'talk' | 'thinking' | 'cheer' | 'oops' | 'hello' | 'curious' | 'proud'
type CoachAvatarSet = Partial<Record<CoachEmote, string>>

/** Coach's face: the avatar set learners see (CH-50), and Platform › Coach's avatar sets (CH-51). */
export type CoachFaceResponse = { set: { set_uuid: string; images: CoachAvatarSet } | null }
export type CoachAvatarSetRow = { set_uuid: string; name: string; images: CoachAvatarSet; active: boolean; missing_required: CoachEmote[]; updated_at: string | null }
export type CoachAvatarSets = { sets: CoachAvatarSetRow[]; required: CoachEmote[]; optional: CoachEmote[] }

export const coachFaceKeys = {
  face: () => `${getAPIUrl()}instance/coach-face`,
  sets: () => `${getAPIUrl()}superadmin/coach/avatar-sets`,
}

const send = async <T>(url: string, method: string, token: string, body?: unknown): Promise<T> => errorHandling(await fetch(url, RequestBodyWithAuthHeader(method, body ?? null, null, token)))

export const coachFaceApi = {
  face: (): Promise<CoachFaceResponse> => swrFetcher(coachFaceKeys.face()),
  sets: (token: string): Promise<CoachAvatarSets> => swrFetcher(coachFaceKeys.sets(), token),
  create: (name: string, token: string) => send<CoachAvatarSetRow>(coachFaceKeys.sets(), 'POST', token, { name }),
  rename: (setUuid: string, name: string, token: string) => send<CoachAvatarSetRow>(`${coachFaceKeys.sets()}/${setUuid}`, 'PATCH', token, { name }),
  upload: async (setUuid: string, emote: CoachEmote, file: File, token: string): Promise<CoachAvatarSetRow> => {
    const form = new FormData()
    form.append('image', file)
    return errorHandling(await fetch(`${coachFaceKeys.sets()}/${setUuid}/images/${emote}`, RequestBodyFormWithAuthHeader('PUT', form, null, token)))
  },
  removeImage: (setUuid: string, emote: CoachEmote, token: string) => send<CoachAvatarSetRow>(`${coachFaceKeys.sets()}/${setUuid}/images/${emote}`, 'DELETE', token),
  turnOn: (setUuid: string, token: string) => send<CoachAvatarSetRow>(`${coachFaceKeys.sets()}/${setUuid}/turn-on`, 'POST', token),
  turnOff: (setUuid: string, token: string) => send<CoachAvatarSetRow>(`${coachFaceKeys.sets()}/${setUuid}/turn-off`, 'POST', token),
  remove: async (setUuid: string, token: string): Promise<void> => { await fetch(`${coachFaceKeys.sets()}/${setUuid}`, RequestBodyWithAuthHeader('DELETE', null, null, token)) },
}
