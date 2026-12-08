import type { BillPayer, Home, Household, Housemate, Phase } from '@services/life/life'
import { tr } from '@/lib/tr'
import { livingLabel } from './setup'

/*
 * A phase's residence: what the home is (bedrooms, or a dorm), who lives there and who pays the bills. It is what
 * the budget needs to know about how someone lives, so it is turned into the two things the budget reads: `living`
 * (own place, roommates, partner, family, dorm) and `household` (who the learner pays for).
 */

export interface Residence { home: Home | null; people: Housemate[]; pays: BillPayer | null }

export const HOUSEMATES: Housemate['who'][] = ['partner', 'roommate', 'parent', 'family', 'kid']
export const housemateLabel = (who: Housemate['who']) => ({
  partner: tr('phases.residence.partner', 'Partner'), roommate: tr('phases.residence.roommate', 'Roommate'),
  parent: tr('phases.residence.parent', 'Parent or guardian'), family: tr('phases.residence.family', 'Other family'), kid: tr('phases.residence.kid', 'Kid'),
})[who]

/** The home choices, in the dropdown's order: studio up to 4+ bedrooms, then a dorm. */
export const HOMES: { key: string; home: Home }[] = [
  { key: '0', home: { kind: 'place', bedrooms: 0 } }, { key: '1', home: { kind: 'place', bedrooms: 1 } }, { key: '2', home: { kind: 'place', bedrooms: 2 } },
  { key: '3', home: { kind: 'place', bedrooms: 3 } }, { key: '4', home: { kind: 'place', bedrooms: 4 } }, { key: 'dorm', home: { kind: 'dorm' } },
]
export const homeKey = (h?: Home | null) => (!h ? '' : h.kind === 'dorm' ? 'dorm' : String(h.bedrooms ?? 1))
export function homeLabel(h?: Home | null): string {
  if (!h) return ''
  if (h.kind === 'dorm') return tr('phases.residence.dorm', 'A dorm')
  const n = h.bedrooms ?? 1
  return n === 0 ? tr('phases.residence.studio', 'A studio') : n >= 4 ? tr('phases.residence.bedrooms_4', '4+ bedrooms') : n === 1 ? tr('phases.residence.bedroom_1', '1 bedroom') : tr('phases.residence.bedrooms', '{{n}} bedrooms', { n })
}

export const PAYERS: BillPayer[] = ['me', 'split', 'others']
export const payerLabel = (p: BillPayer) => ({
  me: tr('phases.residence.pays_me', 'I pay for everyone'), split: tr('phases.residence.pays_split', 'We split the bills'),
  others: tr('phases.residence.pays_others', 'Someone else pays, I cover my own costs'),
})[p]

/** Who pays when nobody said: a parent or guardian at home pays, roommates or a partner split, and kids are the learner's. */
export function defaultPayer(people: Housemate[]): BillPayer | null {
  if (!people.length) return null
  if (people.some((x) => x.who === 'parent')) return 'others'
  if (people.some((x) => x.who === 'roommate' || x.who === 'partner')) return 'split'
  return 'me'
}

/** The residence a phase has, or one read from the older living pick so the editor starts from what is there. */
export function residenceOf(p: Pick<Phase, 'home' | 'people' | 'pays' | 'living' | 'household'>): Residence {
  if (p.home || p.people?.length || p.pays) return { home: p.home || null, people: p.people || [], pays: p.pays || defaultPayer(p.people || []) }
  const people: Housemate[] = []
  if (p.living === 'family') people.push({ who: 'parent' })
  if (p.living === 'roommates') people.push({ who: 'roommate' })
  if (p.living === 'partner' || p.household?.partner) people.push({ who: 'partner' })
  for (const age of p.household?.kids || []) people.push({ who: 'kid', age })
  const home: Home | null = p.living === 'dorm' ? { kind: 'dorm' } : null
  return { home, people, pays: p.living === 'own' && people.length ? 'me' : defaultPayer(people) }
}

/** Everyone who splits the home's costs, the learner included: the grown-ups, when the bills are split. */
export function shareOf(r: Residence): number {
  if (r.pays !== 'split') return 1
  return 1 + r.people.filter((x) => x.who !== 'kid').length
}

/** The budget's two readings of a residence: how they live, and who the learner pays for. */
export function fromResidence(r: Residence): { living: string | null; household: Household | null } {
  const kids = r.people.filter((x) => x.who === 'kid').map((x) => Math.max(0, Math.min(17, x.age ?? 5)))
  const partner = r.people.some((x) => x.who === 'partner'), others = r.people.filter((x) => x.who === 'parent' || x.who === 'family').length
  const living = r.home?.kind === 'dorm' ? 'dorm' : !r.people.length ? (r.home ? 'own' : null)
    : r.pays === 'others' ? 'family' : r.pays === 'split' ? (r.people.some((x) => x.who === 'roommate') || !partner ? 'roommates' : 'partner') : 'own'
  const household: Household | null = r.pays === 'me' ? { partner, kids, ...(others ? { others } : {}) } : kids.length ? { kids } : r.people.length || r.home ? {} : null
  return { living, household }
}

/** Puts a residence on a phase, with what the budget reads worked out from it. */
export function setResidence(p: Phase, r: Residence) {
  const { living, household } = fromResidence(r)
  p.home = r.home; p.people = r.people; p.pays = r.people.length ? r.pays : null
  p.living = living; p.household = household
}

/** "2 bedrooms · with a roommate, splitting the bills", or the older living pick when there is no residence yet. */
export function residenceLabel(p: Pick<Phase, 'home' | 'people' | 'pays' | 'living' | 'household'>): string {
  if (!p.home && !p.people?.length) return livingLabel(p.living)
  const r = residenceOf(p)
  const counts = HOUSEMATES.map((who) => [who, r.people.filter((x) => x.who === who).length] as const).filter(([, n]) => n)
  const who = !counts.length ? tr('phases.residence.alone', 'on my own') : tr('phases.residence.with', 'with {{people}}', { people: counts.map(([w, n]) => peopleWords(w, n)).join(', ') })
  const pays = counts.length && r.pays ? ({ me: tr('phases.residence.paying_all', 'paying for everyone'), split: tr('phases.residence.splitting', 'splitting the bills'), others: tr('phases.residence.covered', 'they cover the home') })[r.pays] : ''
  return [homeLabel(r.home), [who, pays].filter(Boolean).join(', ')].filter(Boolean).join(' · ')
}

/** "a roommate", "2 roommates", "family", "2 kids". */
function peopleWords(who: Housemate['who'], n: number): string {
  if (n === 1) return ({ partner: tr('phases.residence.a_partner', 'a partner'), roommate: tr('phases.residence.a_roommate', 'a roommate'), parent: tr('phases.residence.a_parent', 'a parent or guardian'), family: tr('phases.residence.family_one', 'family'), kid: tr('phases.residence.a_kid', 'a kid') })[who]
  return ({ partner: tr('phases.residence.partners', '{{n}} partners', { n }), roommate: tr('phases.residence.roommates', '{{n}} roommates', { n }), parent: tr('phases.residence.parents', '{{n}} parents or guardians', { n }), family: tr('phases.residence.family_many', 'family'), kid: tr('phases.residence.kids', '{{n}} kids', { n }) })[who]
}
