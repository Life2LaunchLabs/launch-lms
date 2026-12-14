import { tr } from '@/lib/tr'
import type { CoachTipOffer } from './CoachTips'

/**
 * The first-look tips (CH-23): the first time a learner opens one of these parts of the app, Coach offers one short
 * tip pointing at the thing it's about. Which tips exist is still open with Product; add one here with its page,
 * its target (the first selector found wins) and what Tell me more asks Coach.
 */
const FIRST_LOOK: { key: string; path: RegExp; tip: () => Omit<CoachTipOffer, 'key'> & { byPage?: boolean } }[] = [
  {
    key: 'first-look.phase',
    path: /\/plans\/phase\/[^/]+\/?$/,
    tip: () => ({
      text: tr('coach.tips.phase', 'A phase is one stretch of your plan. The goals for it live here, and I can help you pick them.'),
      more: tr('coach.tips.phase_more', 'How do phases work, and how should I pick goals for this one?'),
      target: ['h1'],
    }),
  },
  {
    key: 'first-look.goal',
    path: /\/plans\/(?!phase\/|shared\/)[^/]+\/?$/,
    tip: () => ({
      text: tr('coach.tips.goal', 'This is your goal, one step at a time. Start with the step that’s up next.'),
      more: tr('coach.tips.goal_more', 'How does a goal work, and where should I start?'),
      // From Coach's spot (the edge peek on a computer, the Coach button on a phone), so it never sits over the
      // goal header's ⋯ / switcher (DEV-356).
      atSpot: true,
      // Only the goal's learner gets it, so the goal page offers it once it knows whose goal it is (FEED-772).
      byPage: true,
    }),
  },
  {
    key: 'first-look.resume',
    path: /\/portfolio\/resume\/?$/,
    tip: () => ({
      text: tr('coach.tips.resume', 'Your resume is built from your portfolio. Want help making it stronger?'),
      more: tr('coach.tips.resume_more', 'Help me make my resume stronger.'),
      target: ['h1'],
    }),
  },
  {
    key: 'first-look.portfolio',
    path: /\/portfolio\/?$/,
    tip: () => ({
      text: tr('coach.tips.portfolio', 'Your portfolio keeps what you’ve done in one place. Finished steps show up here.'),
      more: tr('coach.tips.portfolio_more', 'What goes in my portfolio, and how do people see it?'),
      target: ['[data-pf-name]', 'h1'],
    }),
  },
]

/** The first-look tip for a page, if it has one. `byPage` tips are offered by their page, not on arrival. */
export function firstLookTip(pathname: string | null | undefined): (CoachTipOffer & { byPage?: boolean }) | null {
  if (!pathname) return null
  const match = FIRST_LOOK.find((item) => item.path.test(pathname))
  return match ? { key: match.key, ...match.tip() } : null
}

/** The goal page's first-look tip: only for the goal's own learner, never a team member or staff (FEED-772). */
export function goalFirstLookTip(pathname: string | null | undefined, theirOwnGoal: boolean): CoachTipOffer | null {
  const tip = theirOwnGoal ? firstLookTip(pathname) : null
  if (!tip || tip.key !== 'first-look.goal') return null
  return tip
}
