import type { BillPayer, Home, Household, Housemate, Phase } from '@services/life/life'
import { tr } from '@/lib/tr'
import { livingLabel } from './setup'

/*
 * A phase's residence: what the home is (bedrooms, or a dorm), who lives there, who of them pays toward the bills
 * (a tick on each, the learner included) and, when it isn't an even split, the learner's own share. It is what the
 * budget needs to know about how someone lives, so it is turned into what the budget reads: `living` (own place,
 * roommates, partner, family, dorm), `household` (who the learner pays for) and the rent's split.
 */

export interface Residence { home: Home | null; people: Housemate[]; mePays: boolean; myShare: number | null }

type Who = Housemate['who']
export const HOUSEMATES: Who[] = ['partner', 'roommate', 'parent', 'family', 'kid']
export const housemateLabel = (who: Who) => ({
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

/** Whether someone added starts out paying: grown-ups do, except other family; kids never. */
export const paysByDefault = (who: Who) => who === 'partner' || who === 'roommate' || who === 'parent'

/** A new person at home, ticked as paying or not; a parent or guardian takes the bills over from the learner. */
export function addPerson(r: Residence, who: Who): Residence {
  const people = [...r.people, { who, ...(who === 'kid' ? { age: 5 } : {}), pays: paysByDefault(who) }]
  const mePays = who === 'parent' && !r.people.some((x) => x.pays) ? false : r.mePays
  return { ...r, people, mePays, myShare: null }
}

/** How many pay toward the bills, the learner included when they do. */
export const payers = (r: Residence) => (r.mePays ? 1 : 0) + r.people.filter((x) => x.pays).length
/** The learner's share in percent: their own number, or an even split among everyone paying (0 when they don't pay). */
export const myShareOf = (r: Residence) => (!r.mePays ? 0 : r.myShare ?? Math.round(100 / Math.max(1, payers(r))))
/** What each other payer covers: the rest, split evenly among them. */
export const othersShareOf = (r: Residence) => { const n = r.people.filter((x) => x.pays).length; return n ? Math.round((100 - myShareOf(r)) / n) : 0 }

/** The residence a phase has, or one read from the older living pick so the editor starts from what is there. */
export function residenceOf(p: Pick<Phase, 'home' | 'people' | 'pays' | 'living' | 'household' | 'my_share'>): Residence {
  if (p.home || p.people?.length || p.pays) {
    const people = (p.people || []).map((x) => ({ ...x, pays: x.pays ?? (p.pays !== 'me' && paysByDefault(x.who)) }))
    return { home: p.home || null, people, mePays: p.pays !== 'others', myShare: p.my_share ?? null }
  }
  const people: Housemate[] = []
  if (p.living === 'family') people.push({ who: 'parent', pays: true })
  if (p.living === 'roommates') people.push({ who: 'roommate', pays: true })
  if (p.living === 'partner' || p.household?.partner) people.push({ who: 'partner', pays: p.living === 'partner' })
  for (const age of p.household?.kids || []) people.push({ who: 'kid', age, pays: false })
  return { home: p.living === 'dorm' ? { kind: 'dorm' } : null, people, mePays: p.living !== 'family', myShare: null }
}

/** How many ways the rent splits, as the budget's `share` reads it: 1 / the learner's part (2 is half, 1.67 is 60%). */
export function shareOf(r: Residence): number {
  const mine = myShareOf(r)
  if (!mine || mine >= 100) return 1
  return Math.round((100 / mine) * 100) / 100
}

/** Who pays, in the three words the budget and Coach read. */
export function billPayer(r: Residence): BillPayer | null {
  if (!r.people.length) return null
  if (!r.mePays) return 'others'
  return r.people.some((x) => x.pays) ? 'split' : 'me'
}

/** The budget's two readings of a residence: how they live, and who the learner pays for. */
export function fromResidence(r: Residence): { living: string | null; household: Household | null } {
  const kids = r.people.filter((x) => x.who === 'kid').map((x) => Math.max(0, Math.min(17, x.age ?? 5)))
  const paid = r.people.filter((x) => x.who !== 'kid' && !x.pays)
  const partner = paid.some((x) => x.who === 'partner'), others = paid.filter((x) => x.who !== 'partner').length
  const pays = billPayer(r)
  const living = r.home?.kind === 'dorm' ? 'dorm' : !r.people.length ? (r.home ? 'own' : null)
    : pays === 'others' ? 'family' : pays === 'split' ? (r.people.some((x) => x.pays && x.who === 'partner') && !r.people.some((x) => x.pays && x.who !== 'partner') ? 'partner' : 'roommates') : 'own'
  const household: Household | null = pays === 'others' ? (kids.length ? { kids } : {}) : r.people.length || r.home ? { partner, kids, ...(others ? { others } : {}) } : null
  return { living, household }
}

/** Puts a residence on a phase, with what the budget reads worked out from it. */
export function setResidence(p: Phase, r: Residence) {
  const { living, household } = fromResidence(r)
  const pays = billPayer(r)
  p.home = r.home; p.people = r.people; p.pays = pays
  p.my_share = pays === 'split' && r.myShare != null ? r.myShare : null
  p.living = living; p.household = household
  shareLines(p)
}

/**
 * The budget's rent and utilities follow the residence: their split is the learner's share (an uneven one reads
 * "your N% share"), and rent's size is the home's bedrooms. Lines made before the share was set catch up too. When
 * others cover the bills the lines are left for the estimates to take out; an amount the learner typed stays theirs.
 */
export function shareLines(p: Phase) {
  if ((!p.home && !p.people?.length) || p.pays === 'others' || !p.lines?.length) return
  const share = shareOf(residenceOf(p))
  const beds = p.home?.kind === 'place' && p.home.bedrooms != null ? Math.min(4, p.home.bedrooms) : null
  p.lines = p.lines.map((l) => (l.item === 'rent' || l.item === 'utilities'
    ? { ...l, settings: { ...l.settings, share, ...(l.item === 'rent' && beds != null ? { bedrooms: beds } : {}) } } : l))
}

/** "2 bedrooms · with a roommate, you pay 50%", or the older living pick when there is no residence yet. */
export function residenceLabel(p: Pick<Phase, 'home' | 'people' | 'pays' | 'living' | 'household' | 'my_share'>): string {
  if (!p.home && !p.people?.length) return livingLabel(p.living)
  const r = residenceOf(p)
  const counts = HOUSEMATES.map((who) => [who, r.people.filter((x) => x.who === who).length] as const).filter(([, n]) => n)
  const who = !counts.length ? tr('phases.residence.alone', 'on my own') : tr('phases.residence.with', 'with {{people}}', { people: counts.map(([w, n]) => peopleWords(w, n)).join(', ') })
  const pays = !counts.length ? '' : !r.mePays ? tr('phases.residence.covered', 'they cover the bills') : payers(r) === 1 ? tr('phases.residence.paying_all', 'you pay the bills') : tr('phases.residence.you_pay', 'you pay {{n}}%', { n: myShareOf(r) })
  return [homeLabel(r.home), [who, pays].filter(Boolean).join(', ')].filter(Boolean).join(' · ')
}

/** "a roommate", "2 roommates", "family", "2 kids". */
function peopleWords(who: Who, n: number): string {
  if (n === 1) return ({ partner: tr('phases.residence.a_partner', 'a partner'), roommate: tr('phases.residence.a_roommate', 'a roommate'), parent: tr('phases.residence.a_parent', 'a parent or guardian'), family: tr('phases.residence.family_one', 'family'), kid: tr('phases.residence.a_kid', 'a kid') })[who]
  return ({ partner: tr('phases.residence.partners', '{{n}} partners', { n }), roommate: tr('phases.residence.roommates', '{{n}} roommates', { n }), parent: tr('phases.residence.parents', '{{n}} parents or guardians', { n }), family: tr('phases.residence.family_many', 'family'), kid: tr('phases.residence.kids', '{{n}} kids', { n }) })[who]
}
