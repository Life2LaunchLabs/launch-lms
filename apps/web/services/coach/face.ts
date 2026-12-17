import { getAPIUrl } from '@services/config/config'
import { coachApiBase } from './apiBase'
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
  sets: () => `${getAPIUrl()}${coachApiBase()}/avatar-sets`,
}

/** Avatar set calls act on one agent's face (CO-9); left out, the live agent's. */
const forAgent = (url: string, agent?: string | null) => (agent ? `${url}${url.includes('?') ? '&' : '?'}agent=${encodeURIComponent(agent)}` : url)

const send = async <T>(url: string, method: string, token: string, body?: unknown): Promise<T> => errorHandling(await fetch(url, RequestBodyWithAuthHeader(method, body ?? null, null, token)))

export const coachFaceApi = {
  face: (): Promise<CoachFaceResponse> => swrFetcher(coachFaceKeys.face()),
  sets: (token: string, agent?: string | null): Promise<CoachAvatarSets> => swrFetcher(forAgent(coachFaceKeys.sets(), agent), token),
  create: (name: string, token: string, agent?: string | null) => send<CoachAvatarSetRow>(forAgent(coachFaceKeys.sets(), agent), 'POST', token, { name }),
  rename: (setUuid: string, name: string, token: string, agent?: string | null) => send<CoachAvatarSetRow>(forAgent(`${coachFaceKeys.sets()}/${setUuid}`, agent), 'PATCH', token, { name }),
  upload: async (setUuid: string, emote: CoachEmote, style: CoachFaceStyle, file: File, token: string, agent?: string | null): Promise<CoachAvatarSetRow> => {
    const form = new FormData()
    form.append('image', file)
    return errorHandling(await fetch(forAgent(`${coachFaceKeys.sets()}/${setUuid}/images/${emote}?style=${style}`, agent), RequestBodyFormWithAuthHeader('PUT', form, null, token)))
  },
  /** A whole kit (DEV-352): loose files, a folder or a .zip. Each file's folder path tells its style, e.g. light/idle.png. */
  uploadKit: async (setUuid: string, files: File[], token: string, agent?: string | null): Promise<CoachKitResult> => {
    const form = new FormData()
    for (const file of files) {
      form.append('files', file)
      form.append('paths', file.webkitRelativePath || file.name)
    }
    return errorHandling(await fetch(forAgent(`${coachFaceKeys.sets()}/${setUuid}/kit`, agent), RequestBodyFormWithAuthHeader('POST', form, null, token)))
  },
  removeImage: (setUuid: string, emote: CoachEmote, style: CoachFaceStyle, token: string, agent?: string | null) => send<CoachAvatarSetRow>(forAgent(`${coachFaceKeys.sets()}/${setUuid}/images/${emote}?style=${style}`, agent), 'DELETE', token),
  turnOn: (setUuid: string, token: string, agent?: string | null) => send<CoachAvatarSetRow>(forAgent(`${coachFaceKeys.sets()}/${setUuid}/turn-on`, agent), 'POST', token),
  turnOff: (setUuid: string, token: string, agent?: string | null) => send<CoachAvatarSetRow>(forAgent(`${coachFaceKeys.sets()}/${setUuid}/turn-off`, agent), 'POST', token),
  remove: async (setUuid: string, token: string): Promise<void> => { await fetch(`${coachFaceKeys.sets()}/${setUuid}`, RequestBodyWithAuthHeader('DELETE', null, null, token)) },
}
