import { getAPIUrl } from '@services/config/config'
import { RequestBodyFormWithAuthHeader, RequestBodyWithAuthHeader, errorHandling, swrFetcher } from '@services/utils/ts/requests'

/** The emote names the API uses; the library's CoachEmote is the same list (components/Hub/library/coachFaces.ts). */
type CoachEmote = 'idle' | 'talk' | 'thinking' | 'cheer' | 'oops' | 'hello' | 'curious' | 'proud'
/** A face style (DEV-352): dark faces for light backgrounds, light faces for dark ones. */
export type CoachFaceStyle = 'dark' | 'light'
type CoachFaces = Partial<Record<CoachEmote, string>>
type CoachSides = Record<CoachFaceStyle, CoachFaces>

/** Coach's face: the avatar set learners see (CH-50), and Platform › Coach's avatar sets (CH-51). `images` is the dark side. */
export type CoachFaceResponse = { set: { set_uuid: string; images: CoachFaces; sides: CoachSides } | null }
export type CoachAvatarSetRow = {
  set_uuid: string; name: string; images: CoachFaces; sides: CoachSides; active: boolean
  missing_required: CoachEmote[]; missing: Record<CoachFaceStyle, CoachEmote[]>; updated_at: string | null
}
export type CoachAvatarSets = { sets: CoachAvatarSetRow[]; required: CoachEmote[]; optional: CoachEmote[] }
export type CoachKitResult = CoachAvatarSetRow & { added: string[]; skipped: { file: string; reason: string }[] }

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
  upload: async (setUuid: string, emote: CoachEmote, style: CoachFaceStyle, file: File, token: string): Promise<CoachAvatarSetRow> => {
    const form = new FormData()
    form.append('image', file)
    return errorHandling(await fetch(`${coachFaceKeys.sets()}/${setUuid}/images/${emote}?style=${style}`, RequestBodyFormWithAuthHeader('PUT', form, null, token)))
  },
  /** A whole kit (DEV-352): loose files, a folder or a .zip. Each file's folder path tells its style, e.g. light/idle.png. */
  uploadKit: async (setUuid: string, files: File[], token: string): Promise<CoachKitResult> => {
    const form = new FormData()
    for (const file of files) {
      form.append('files', file)
      form.append('paths', file.webkitRelativePath || file.name)
    }
    return errorHandling(await fetch(`${coachFaceKeys.sets()}/${setUuid}/kit`, RequestBodyFormWithAuthHeader('POST', form, null, token)))
  },
  removeImage: (setUuid: string, emote: CoachEmote, style: CoachFaceStyle, token: string) => send<CoachAvatarSetRow>(`${coachFaceKeys.sets()}/${setUuid}/images/${emote}?style=${style}`, 'DELETE', token),
  turnOn: (setUuid: string, token: string) => send<CoachAvatarSetRow>(`${coachFaceKeys.sets()}/${setUuid}/turn-on`, 'POST', token),
  turnOff: (setUuid: string, token: string) => send<CoachAvatarSetRow>(`${coachFaceKeys.sets()}/${setUuid}/turn-off`, 'POST', token),
  remove: async (setUuid: string, token: string): Promise<void> => { await fetch(`${coachFaceKeys.sets()}/${setUuid}`, RequestBodyWithAuthHeader('DELETE', null, null, token)) },
}
