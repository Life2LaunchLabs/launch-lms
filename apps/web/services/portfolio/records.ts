import { getAPIUrl } from '@services/config/config'
import { RequestBodyFormWithAuthHeader, RequestBodyWithAuthHeader, errorHandling } from '@services/utils/ts/requests'

// The portfolio's own records: who you are, the highlights band and layout, credentials, people and quotes,
// résumé versions and documents. Each save returns the saved item; the page refetches the shell when it needs more.

/** A number people notice first, and what it means. */
export type Highlight = { value: string; label: string }
export type LookId = 'launch' | 'playful' | 'professional' | 'gallery' | 'volt' | 'arcade'
export type LookMode = 'light' | 'dark' | 'system'
export type SectionType = 'highlights' | 'feature' | 'about' | 'experience' | 'projects' | 'credentials' | 'results' | 'headed' | 'people'
/** One section in a row of the stack: its width in sixths (2, 3, 4 or 6). */
export type StackItem = { type: SectionType; u: number }
export type FeatureKind = 'project' | 'experience' | 'quote' | 'badge' | 'credential' | 'link'
export type FeatureItem = { kind: FeatureKind; ref: string }
/** The front page's layout and the learner's look (null until they pick one), light or dark, accent and banner. */
export type PortfolioLayout = {
  header: 'left' | 'center'; sections: 'grid' | 'list'; look?: LookId | null
  /** The account's look while none is picked here: Playful for accounts made before Launch, else Launch. Read only. */
  look_default?: LookId | null
  mode?: LookMode | null; accent?: string | null; banner?: string; banner_image?: { asset_uuid: string; url: string } | null
  /** Rows of up to three sections; null while the learner is on the look's suggested layout. */
  stack?: StackItem[][] | null
  /** The learner's own section titles, which follow them to every look. */
  names?: Partial<Record<SectionType, string>>
  /** Heights in px per look ("volt") and per look on phones ("volt:phone"); 0 fits the content. */
  heights?: Record<string, Partial<Record<SectionType, number>>>
  features?: FeatureItem[]
  feature_autoplay?: boolean
}
/** What a layout save takes: the accent as "" clears it, and a photo is sent by its asset. */
export type LayoutChange = Partial<Omit<PortfolioLayout, 'banner_image'>> & { banner_image_uuid?: string }

async function send(path: string, method: string, payload: unknown, token: string) {
  const response = await fetch(`${getAPIUrl()}portfolio/me/${path}`, RequestBodyWithAuthHeader(method, payload, null, token))
  return errorHandling(response)
}

const crud = (path: string) => ({
  create: (payload: unknown, token: string) => send(path, 'POST', payload, token),
  update: (uuid: string, payload: unknown, token: string) => send(`${path}/${uuid}`, 'PATCH', payload, token),
  remove: (uuid: string, token: string) => send(`${path}/${uuid}`, 'DELETE', null, token),
})

export const updateMyIdentity = (payload: { first_name?: string; last_name?: string; preferred_name?: string }, token: string) => send('identity', 'PATCH', payload, token)
export const updateMyHighlights = (highlights: Highlight[], token: string): Promise<{ highlights: Highlight[]; layout: PortfolioLayout }> => send('highlights', 'PUT', { highlights }, token)
export const updateMyLayout = (layout: LayoutChange, token: string): Promise<{ highlights: Highlight[]; layout: PortfolioLayout }> => send('layout', 'PUT', layout, token)
/** The email and phone printed on the learner's résumé, never shown on the portfolio. */
export type ResumeContact = { email: string; phone: string }
/** Let people who see your shared portfolio ask to connect. */
export const updateConnectRequests = (on: boolean, token: string): Promise<{ connect_requests: boolean }> => send('connect-requests', 'PUT', { on }, token)
export const markProgressSeen = (quest: number, token: string): Promise<{ seen: number[] }> => send('progress', 'PUT', { quest }, token)
export const credentials = crud('credentials')
export const contacts = crud('contacts')
export const quotes = crud('quotes')

// My people access: add or link someone by their account, then the two switches for what they may see.
const q = encodeURIComponent
export const peopleAccess = {
  add: (handle: string, token: string) => send('contacts/account', 'POST', { handle }, token),
  link: (contactUuid: string, handle: string, token: string) => send(`contacts/${q(contactUuid)}/account`, 'PUT', { handle }, token),
  set: (contactUuid: string, access: { portfolio: boolean; plans: boolean }, token: string) => send(`contacts/${q(contactUuid)}/access`, 'PUT', access, token),
}

export const results = crud('results')
export const resumeVersions = crud('resume-versions')
export const documents = crud('documents')

// Imports from other apps: a preview to pick from, then a one-time copy. The file is sent again with the picks.
export type ImportSource = 'cis' | 'linkedin' | 'resume'
export type ImportItem = { key: string; group: string; kind: string; title: string; detail: string; already: boolean }
export type ImportPreview = { source: ImportSource; label: string; items: ImportItem[]; kept: Record<string, number>; skipped: string[] }
export type ImportResult = { import_uuid: string; added: Record<string, number>; kept: Record<string, number> }
export type PastImport = { import_uuid: string; source: ImportSource; label: string; filename: string; added: Record<string, number>; kept: Record<string, number>; creation_date: string }

async function sendForm(path: string, form: FormData, token: string) {
  return errorHandling(await fetch(`${getAPIUrl()}portfolio/me/${path}`, RequestBodyFormWithAuthHeader('POST', form, null, token)))
}

function importForm(source: ImportSource, file: File, keys?: string[]) {
  const form = new FormData()
  form.append('source', source)
  form.append('file', file)
  if (keys) form.append('keys', JSON.stringify(keys))
  return form
}

export const previewImport = (source: ImportSource, file: File, token: string): Promise<ImportPreview> => sendForm('imports/preview', importForm(source, file), token)
export const runImport = (source: ImportSource, file: File, keys: string[], token: string): Promise<ImportResult> => sendForm('imports', importForm(source, file, keys), token)
export const listImports = (token: string): Promise<PastImport[]> => send('imports', 'GET', null, token)
// Oregon CIS work a school sent, waiting for the learner to bring in or turn down (api: services/portfolio_held_imports.py).
export type WaitingImport = { held_uuid: string; org_name: string; sent_by: string; summary: { items?: number; groups?: Record<string, number> }; expires_at: string }
export const listWaitingImports = (token: string): Promise<WaitingImport[]> => send('imports/waiting', 'GET', null, token)
export const bringInWaiting = (heldUuid: string, token: string): Promise<ImportResult> => send(`imports/waiting/${encodeURIComponent(heldUuid)}`, 'POST', null, token)
export const declineWaiting = (heldUuid: string, token: string) => send(`imports/waiting/${encodeURIComponent(heldUuid)}`, 'DELETE', null, token)

// Asked-for quotes: the learner asks someone about one experience or project; they answer from the emailed link.
export type QuoteAskPayload = { contact_uuid?: string; name?: string; role_label?: string; email?: string; timeline_uuid?: string; project_uuid?: string; note: string }
export type QuoteRequestView = { learner: { name: string; first_name: string }; item: { kind: 'experience' | 'project'; title: string; detail: string }; note: string; name: string; role_label: string }
export const askForQuote = (payload: QuoteAskPayload, token: string) => send('quotes/ask', 'POST', payload, token)
export const takeBackAsk = (quoteUuid: string, token: string) => send(`quotes/${quoteUuid}/ask`, 'DELETE', null, token)

async function quoteRequest(token: string, method: string, payload?: unknown) {
  const response = await fetch(`${getAPIUrl()}portfolio/quote-requests/${encodeURIComponent(token)}`, { method, headers: { 'Content-Type': 'application/json' }, credentials: 'omit', body: payload ? JSON.stringify(payload) : undefined })
  return errorHandling(response)
}
export const getQuoteRequest = (token: string): Promise<QuoteRequestView> => quoteRequest(token, 'GET')
export const answerQuoteRequest = (token: string, payload: { name: string; role_label: string; body: string; reference: boolean }) => quoteRequest(token, 'POST', payload)

// The interest quiz (O*NET's Mini Interest Profiler): 30 activities rated 0 to 4. Taking it saves the RIASEC
// result to "What I'm like" and returns careers whose interest profile lines up, with pay where we have it.
export type QuizCareer = { code: string; soc: string; title: string; job_zone: number | null; top_interests: string; match: number; pay: { yearly: number; place: string; year: number | null } | null }
export type InterestQuiz = {
  items: Array<{ n: number; type: string; text: string }>
  answers: Array<{ value: number; label: string }>
  types: Array<{ key: string; label: string }>
  max: number; credit: string; links: { tool: string; license: string }
}
/** The learner's one interest result: `way` is how they took it last (the quiz or the picture sort), `max` its top score. */
export type QuizTaken = { way?: 'interest_quiz' | 'picture_sort'; max?: number; result: any; scores: Record<string, number>; code: string; careers: QuizCareer[] }
export const getInterestQuiz = async (token: string): Promise<{ quiz: InterestQuiz; taken: QuizTaken | null }> => {
  const response = await fetch(`${getAPIUrl()}portfolio/me/interest-quiz`, RequestBodyWithAuthHeader('GET', null, null, token))
  return errorHandling(response)
}
export const takeInterestQuiz = (answers: number[], token: string): Promise<QuizTaken> => send('interest-quiz', 'POST', { answers }, token)

// The picture sort: our own 36 photo cards (six per interest type) answered no, not sure or yes. Saved and
// matched to careers like the quiz.
export type PictureCard = { key: string; type: string; text: string; photo: string | null; alt: string; credit: { author: string; license: string; url: string } | null }
export type PictureSort = { cards: PictureCard[]; answers: Array<{ value: number; label: string }>; types: Array<{ key: string; label: string }>; max: number }
export const getPictureSort = async (token: string): Promise<{ sort: PictureSort; taken: QuizTaken | null }> => {
  const response = await fetch(`${getAPIUrl()}portfolio/me/picture-sort`, RequestBodyWithAuthHeader('GET', null, null, token))
  return errorHandling(response)
}
export const takePictureSort = (answers: Record<string, number>, token: string): Promise<QuizTaken> => send('picture-sort', 'POST', { answers }, token)

// The pathway profiler (C-8): 20 cards rated 1 to 5 find Care, Create, Build or Explore. What's hard about
// planning is saved on its own, privately: only the learner and Coach read it (PN-81).
export type PathwayKey = 'care' | 'create' | 'build' | 'explore'
export type PathwayProfiler = {
  pathways: Array<{ key: PathwayKey; label: string; meaning: string; saturday: string }>
  cards: Array<{ key: string; pathway: PathwayKey; title: string; line: string }>
  scale: Array<{ value: number; label: string }>
  strengths: Array<{ key: string; label: string }>
  causes: Array<{ key: string; title: string; label: string }>
  worries: Array<{ key: string; label: string }>
  max_strengths: number; max_causes: number; min: number; max: number; tie_gap: number; exploring_at: number
}
export type ProfilerAnswers = { ratings: Record<string, number>; tiebreak: PathwayKey | null; strengths: string[]; causes: string[] }
export type PlanningWorries = { picked: string[]; other: string }
export type ProfilerTaken = { result: any; pathway: PathwayKey | null; also: PathwayKey | null; summary: string; scores: Record<PathwayKey, number> }
export const getPathwayProfiler = async (token: string): Promise<{ profiler: PathwayProfiler; taken: any | null }> => {
  const response = await fetch(`${getAPIUrl()}portfolio/me/pathway-profiler`, RequestBodyWithAuthHeader('GET', null, null, token))
  return errorHandling(response)
}
export const takePathwayProfiler = (answers: ProfilerAnswers, token: string): Promise<ProfilerTaken> => send('pathway-profiler', 'POST', { answers }, token)
export type BuiltinActivityKey = 'pathway_profiler' | 'interest_quiz' | 'picture_sort'
/** Start or resume the learner's run of a built-in activity from the portfolio: the same pages a plan's step plays. */
export const startBuiltinActivity = (key: BuiltinActivityKey, token: string): Promise<{ activity: any; run: any }> => send(`builtin/${key}/run`, 'POST', {}, token)
export const savePlanningWorries = (worries: PlanningWorries, token: string): Promise<PlanningWorries & { labels: string[] }> => send('planning-worries', 'PUT', worries, token)
