/**
 * Coach's emotes (D-9, CH-50 to CH-52). Every avatar set names its images by these emotes, so any set with the same
 * names drops in. The default art pack, the acorn (DEV-352), ships with the app under /images/coach/default/<style>
 * (the proxy skips /images, so the files are served as they are).
 */
export const REQUIRED_EMOTES = ['idle', 'talk', 'thinking', 'cheer', 'oops'] as const
export const OPTIONAL_EMOTES = ['hello', 'curious', 'proud'] as const
export const COACH_EMOTES = [...REQUIRED_EMOTES, ...OPTIONAL_EMOTES] as const
export type CoachEmote = (typeof COACH_EMOTES)[number]

/**
 * A face style (DEV-352): `dark` faces (a charcoal face) sit on light backgrounds, `light` faces (a white face) on
 * dark or colored ones. Coach picks the style from the learner's look: its dark side shows light faces.
 */
export const COACH_STYLES = ['dark', 'light'] as const
export type CoachStyle = (typeof COACH_STYLES)[number]

/** One style of an avatar set: an image URL for each emote it has. A style may leave out optional emotes. */
export type CoachFaces = Partial<Record<CoachEmote, string>>
/** An avatar set: its faces in each style. A set may have only one style; the other then falls back to it. */
export type CoachAvatarSet = Partial<Record<CoachStyle, CoachFaces>>

const defaultFaces = (style: CoachStyle) => Object.fromEntries(
  COACH_EMOTES.map((emote) => [emote, `/images/coach/default/${style}/${emote}.svg`]),
) as Record<CoachEmote, string>

/** The acorn, in both styles. */
export const DEFAULT_COACH_SETS: Record<CoachStyle, Record<CoachEmote, string>> = { dark: defaultFaces('dark'), light: defaultFaces('light') }
/** The default pack's faces for light backgrounds. */
export const DEFAULT_COACH_SET = DEFAULT_COACH_SETS.dark

/** The style that suits a surface: light faces on the dark side of a look, dark faces on the light side. */
export const styleForSurface = (darkSurface: boolean): CoachStyle => darkSurface ? 'light' : 'dark'

export function isCoachEmote(value: unknown): value is CoachEmote {
  return typeof value === 'string' && (COACH_EMOTES as readonly string[]).includes(value)
}

/** CH-51: a style of a set can be used only when it has an image for every required emote. */
export function missingRequiredEmotes(faces: CoachFaces | null | undefined): CoachEmote[] {
  return REQUIRED_EMOTES.filter((emote) => !faces?.[emote])
}

/**
 * The faces to draw in a style. CH-50: no usable set means the default pack. DEV-352: a set shows the style asked
 * for when that style is complete, else its other style, so an uploaded set never mixes with the acorn.
 */
export function coachFacesFor(set: CoachAvatarSet | null | undefined, style: CoachStyle = 'dark'): CoachFaces {
  const other: CoachStyle = style === 'dark' ? 'light' : 'dark'
  for (const pick of [style, other]) {
    const faces = set?.[pick]
    if (faces && missingRequiredEmotes(faces).length === 0) return faces
  }
  return DEFAULT_COACH_SETS[style]
}

/**
 * The image to show for an emote in a style. CH-51: an optional emote the faces leave out shows their own idle, so
 * two art styles never mix.
 */
export function coachFaceSrc(emote: CoachEmote | string | null | undefined, set?: CoachAvatarSet | null, style: CoachStyle = 'dark'): string {
  const wanted: CoachEmote = isCoachEmote(emote) ? emote : 'idle'
  const faces = coachFacesFor(set, style)
  return faces[wanted] || faces.idle || DEFAULT_COACH_SETS[style].idle
}

/** The faces Coach can pick for a reply; the app picks the rest at fixed moments (CH-52). */
export const REPLY_EMOTES = ['idle', 'talk', 'curious', 'cheer'] as const

/**
 * Coach's face in a conversation (CH-52): thinking while Coach replies, oops when Coach couldn't respond, otherwise
 * the face Coach picked for its latest reply (idle if it picked none).
 */
export function coachFace(sending: boolean, error: string, messages: readonly { role: string; emote?: string | null }[]): CoachEmote {
  if (sending) return 'thinking'
  if (error) return 'oops'
  const last = [...messages].reverse().find((message) => message.role === 'assistant')?.emote
  return last && (REPLY_EMOTES as readonly string[]).includes(last) ? last as CoachEmote : 'idle'
}
