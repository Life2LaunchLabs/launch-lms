import type { Phase } from '@services/life/life'
import type { Fit, Pathway } from '@services/life/thresholds'
import { changeParts } from '@components/Plans/threshold/thresholdModel'
import { tr } from '@/lib/tr'

const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/**
 * TR-21: what changes in each option, in words and never as a count. Changes every option shares show once,
 * above the table, and come off each option's own list.
 */
export function changesByOption(current: Phase, options: Phase[]): { shared: string[]; each: string[][] } {
  const lists = options.map((option) => changeParts(current, option).map(cap))
  const shared = lists.length > 1 ? lists[0].filter((change) => lists.every((list) => list.includes(change))) : []
  return { shared, each: lists.map((list) => list.filter((change) => !shared.includes(change))) }
}

export type GapKey = 'activities' | 'living' | 'dates' | 'budget' | 'getting_in'

// eslint-disable-next-line no-unused-vars -- parameter names in a function type
const HAS: Record<GapKey, (p: Phase, gettingIn: Record<string, string>) => boolean> = {
  activities: (p) => Boolean(p.activities?.length),
  living: (p) => Boolean(p.living),
  dates: (p) => !p.undated,
  budget: (p) => Boolean(p.lines?.length),
  getting_in: (p, gettingIn) => Boolean(gettingIn[p.id]?.trim()),
}

/** TR-22: what each option is missing that another option has, so the comparison can be made fair. */
export function gapsOf(options: Phase[], gettingIn: Record<string, string>): GapKey[][] {
  const keys = Object.keys(HAS) as GapKey[]
  return options.map((option) => keys.filter((key) => !HAS[key](option, gettingIn) && options.some((other) => other !== option && HAS[key](other, gettingIn))))
}

/**
 * TR-22: the fill-in sheet's lead. It says the other options have this only when one really does (a gap);
 * otherwise it is a plain prompt.
 */
export function fillLead(option: string, isGap: boolean): string {
  return isGap
    ? tr('plans.compare.fill_lead', 'In {{option}}. Your other options have this, so filling it in keeps the comparison fair.', { option })
    : tr('plans.compare.fill_lead_plain', 'In {{option}}.', { option })
}

export const gapLabel = (key: GapKey) => ({
  activities: tr('plans.compare.gap.activities', 'What you’d do'),
  living: tr('plans.compare.gap.living', 'Where you’d live'),
  dates: tr('plans.compare.gap.dates', 'How long it lasts'),
  budget: tr('plans.compare.gap.budget', 'A budget'),
  getting_in: tr('plans.compare.gap.getting_in', 'What it takes to get in'),
}[key])

export const pathwayLabel = (pathway: Pathway) => ({
  care: tr('plans.compare.pathway.care', 'Care'), create: tr('plans.compare.pathway.create', 'Create'),
  build: tr('plans.compare.pathway.build', 'Build'), explore: tr('plans.compare.pathway.explore', 'Explore'),
}[pathway])

/** The pathway a career's work leans on, from its SOC major group (the first two digits of its O*NET code). */
export function careerPathway(code?: string | null): Pathway | null {
  const group = Number((code || '').slice(0, 2))
  if ([15, 17, 47, 49, 51, 53].includes(group)) return 'build'
  if ([21, 25, 29, 31, 33, 39].includes(group)) return 'care'
  if (group === 27) return 'create'
  if (group === 19) return 'explore'
  return null
}

export interface SkillsLine { text: string; tone: 'good' | 'warn' | 'muted' }

/**
 * TR-21: how an option fits the learner's skills and the way they learn, suggested only from what the app knows:
 * their own pathway result and the work the option leads to. When it knows neither, it says so.
 */
export function skillsLine(pathway: Pathway | null | undefined, option: Phase): SkillsLine {
  const work = (option.activities || []).find((activity) => activity.career)
  const leans = careerPathway(work?.career)
  if (!pathway || !leans) return { text: tr('plans.compare.skills.unknown', 'Nothing to go on yet'), tone: 'muted' }
  if (leans === pathway) return { text: tr('plans.compare.skills.fits', 'Fits your {{pathway}} pathway', { pathway: pathwayLabel(pathway) }), tone: 'good' }
  return { text: tr('plans.compare.skills.leans', 'Leans on {{leans}} work. Your pathway is {{pathway}}.', { leans: pathwayLabel(leans), pathway: pathwayLabel(pathway) }), tone: 'warn' }
}

/** Tapping a value's rating moves it on: fits, partly, doesn't fit, then not rated. */
export const nextFit = (fit?: Fit | null): Fit | null => (fit == null ? 'fits' : fit === 'fits' ? 'partly' : fit === 'partly' ? 'not' : null)

/** Starter prompts for the learner's notes (TR-21). */
export const NUDGES = () => [
  tr('plans.compare.nudge.affects', 'Who else does this affect?'),
  tr('plans.compare.nudge.let_go', 'What would be hard to let go of?'),
  tr('plans.compare.nudge.gut', 'Which feels right in your gut?'),
  tr('plans.compare.nudge.year', 'What would a year from now look like?'),
]

/** Options in the learner's ranking order: first choice first (TR-23). */
export const ranked = (options: Phase[]) => [...options].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99))
