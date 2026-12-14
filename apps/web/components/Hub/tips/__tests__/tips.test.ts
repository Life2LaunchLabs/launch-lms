import { describe, expect, test } from 'bun:test'
import { placeTip } from '../CoachTips'
import { firstLookTip } from '../firstLookTips'
import { coachFace } from '../../library/coachFaces'

const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect
const desk = { width: 1440, height: 900 }
const phone = { width: 390, height: 844 }

describe('CH-23: the first look at a part of the app offers one tip about it', () => {
  test('the goal, phase, portfolio and resume each have their own tip', () => {
    expect(firstLookTip('/orgs/a/plans/goal-uuid', true)?.key).toBe('first-look.goal')
    expect(firstLookTip('/plans/phase/p1')?.key).toBe('first-look.phase')
    expect(firstLookTip('/portfolio')?.key).toBe('first-look.portfolio')
    expect(firstLookTip('/portfolio/resume')?.key).toBe('first-look.resume')
  })
  test('other pages bring no tip', () => {
    for (const path of ['/plans', '/discover', '/portfolio/projects', '/plans/shared/u1', null]) expect(firstLookTip(path)).toBe(null)
  })
  test('a first-look tip points at the thing it is about', () => {
    expect(firstLookTip('/portfolio')?.target?.[0]).toContain('data-pf-name')
  })
  // DEV-356: the goal page's tip never covers the goal header's ⋯ / switcher: it comes from Coach's spot
  // (the edge peek on a computer, the Coach button in the tab bar on a phone) and goes away with the page.
  test('the goal page tip comes from Coach’s spot, not from inside the goal header', () => {
    const tip = firstLookTip('/plans/g1', true)
    expect(tip?.target).toBe(undefined)
    expect(tip?.atSpot).toBe(true)
  })
})

describe('CH-23, CH-24: a tip points at its target and never covers it', () => {
  test('on a computer it sits beside the target, pointing left', () => {
    const placed = placeTip(rect(300, 200, 400, 56), null, desk, false)
    expect(placed?.pointer).toBe('left')
    expect(placed?.style.left).toBe(714)
  })
  test('on a phone it sits under the target, pointing up, inside the screen', () => {
    const placed = placeTip(rect(24, 270, 342, 72), null, phone, true)
    expect(placed?.pointer).toBe('up')
    expect(placed?.style.top).toBe(356)
    expect(Number(placed?.style.left) >= 12).toBe(true)
  })
  test('a target near the bottom gets the tip above it', () => {
    expect(placeTip(rect(24, 760, 342, 60), null, phone, true)?.pointer).toBe('down')
  })
  test('a target scrolled out of view hides the tip', () => {
    expect(placeTip(rect(24, 1200, 342, 60), null, phone, true)).toBe(null)
  })
})

// DEV-360: "This is your goal" is for the goal's own learner. A parent on the learner's team (or a helper or staff
// member) opening the goal is not its learner, so the page never says it's theirs and the tip never comes.
describe('DEV-360: only the goal’s own learner is told it is their goal', () => {
  test('a parent on the learner’s team opening the goal gets no "This is your goal" tip', () => {
    expect(firstLookTip('/orgs/a/plans/goal-uuid')).toBe(null)
    expect(firstLookTip('/orgs/a/plans/goal-uuid', false)).toBe(null)
  })
  test('the goal’s own learner gets it', () => {
    expect(firstLookTip('/orgs/a/plans/goal-uuid', true)?.text).toContain('This is your goal')
  })
  test('pages that are not about the viewer’s own goal keep their tips without the page saying so', () => {
    expect(firstLookTip('/plans/phase/p1')?.key).toBe('first-look.phase')
    expect(firstLookTip('/portfolio')?.key).toBe('first-look.portfolio')
  })
})

describe('CH-25: a tip that is not about the page comes from Coach’s spot', () => {
  test('on a computer it points right at the edge peek', () => {
    const placed = placeTip(null, rect(1390, 420, 36, 36), desk, false)
    expect(placed?.pointer).toBe('right')
    expect(Number(placed?.style.left) + 300 < 1390).toBe(true)
  })
  test('on a phone it points down at the Coach button', () => {
    const placed = placeTip(null, rect(318, 774, 48, 48), phone, true)
    expect(placed?.pointer).toBe('down-end')
    expect(placed?.style.bottom).toBe(844 - 774 + 14)
  })
  test('with no spot on screen there is nowhere to show it', () => {
    expect(placeTip(null, null, desk, false)).toBe(null)
  })
})

describe('CH-52: the app picks the face at fixed moments, Coach picks it for a reply', () => {
  const reply = [{ role: 'user', emote: null }, { role: 'assistant', emote: 'curious' }]
  test('thinking while Coach replies', () => expect(coachFace(true, '', reply)).toBe('thinking'))
  test('oops when Coach could not respond', () => expect(coachFace(false, 'No reply', reply)).toBe('oops'))
  test('otherwise the face Coach picked for its latest reply', () => expect(coachFace(false, '', reply)).toBe('curious'))
  test('a reply without a face, or with one only the app picks, shows idle', () => {
    expect(coachFace(false, '', [{ role: 'assistant' }])).toBe('idle')
    expect(coachFace(false, '', [{ role: 'assistant', emote: 'proud' }])).toBe('idle')
  })
})
