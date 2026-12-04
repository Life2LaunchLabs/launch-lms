/**
 * Coach's emotes (D-9, CH-50 to CH-52). Every avatar set names its images by these emotes, so any set with the same
 * names drops in. The default art pack ships with the app under /images/coach/default (the proxy skips /images, so the files are served as they are).
 */
export const REQUIRED_EMOTES = ['idle', 'talk', 'thinking', 'cheer', 'oops'] as const
export const OPTIONAL_EMOTES = ['hello', 'curious', 'proud'] as const
export const COACH_EMOTES = [...REQUIRED_EMOTES, ...OPTIONAL_EMOTES] as const
export type CoachEmote = (typeof COACH_EMOTES)[number]

/** An avatar set: an image URL for each emote it has. A set may leave out optional emotes. */
export type CoachAvatarSet = Partial<Record<CoachEmote, string>>

export const DEFAULT_COACH_SET: Record<CoachEmote, string> = Object.fromEntries(
  COACH_EMOTES.map((emote) => [emote, `/images/coach/default/${emote}.svg`]),
) as Record<CoachEmote, string>

export function isCoachEmote(value: unknown): value is CoachEmote {
  return typeof value === 'string' && (COACH_EMOTES as readonly string[]).includes(value)
}

/** CH-51: a set can be turned on only when it has an image for every required emote. */
export function missingRequiredEmotes(set: CoachAvatarSet | null | undefined): CoachEmote[] {
  return REQUIRED_EMOTES.filter((emote) => !set?.[emote])
}

/**
 * The image to show for an emote. CH-50: no usable set means the default pack. CH-51: an optional emote the set
 * leaves out shows the set's own idle, so two art styles never mix.
 */
export function coachFaceSrc(emote: CoachEmote | string | null | undefined, set?: CoachAvatarSet | null): string {
  const wanted: CoachEmote = isCoachEmote(emote) ? emote : 'idle'
  const pack = set && missingRequiredEmotes(set).length === 0 ? set : DEFAULT_COACH_SET
  return pack[wanted] || pack.idle || DEFAULT_COACH_SET.idle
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
