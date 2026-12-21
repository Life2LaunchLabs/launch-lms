import { describe, expect, test } from 'bun:test'
import React from 'react'
import { readFileSync } from 'fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { CoachAskLine } from '@components/Hub/library/CoachAskLine'
import { PlanChangeCard } from '@components/Hub/library/PlanChangeCard'
import { ActivityOption, ActivityTile } from '@components/Hub/library/ActivityChoice'
import { CoachLine as ThresholdCoachLine } from '@components/Plans/threshold-parts'
import { addToLabel, proposedStepIds } from '@components/Hub/conversation/HubStepChangeCards'

const noop = () => {}
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

// DEV-356 item 1: coach activities are flat (no raised bottom edge) and, in the Launch look, salmon.
describe('coach activities use Launch salmon with no raised edges', () => {
  test('answer options and tiles have no raised bottom edge', () => {
    const html = renderToStaticMarkup(<><ActivityOption label="Friends" selected /><ActivityTile label="Music" selected /></>)
    expect(html).not.toContain('border-b-[5px]')
  })
  test('no coach activity part draws a raised edge', () => {
    for (const file of ['../ActivityChoice.tsx', '../ActivityThreadParts.tsx', '../../../CoachActivity/thread/Made.tsx', '../../../CoachActivity/result/ResultMoment.tsx']) {
      expect(read(file)).not.toContain('border-b-[5px]')
    }
  })
  test('in the Launch look the activity points the brand tokens at primary (salmon), unless the learner picked an accent', () => {
    const css = read('../../../../styles/looks.css')
    expect(css).toContain("[data-look='launch']:not([data-accent]) [data-coach-activity]")
    expect(/\[data-coach-activity\] \{\s*--brand: var\(--primary\);/.test(css)).toBe(true)
    // Tailwind's bg-brand reads --color-brand, which resolves where it is declared: the activity must set it again.
    expect(css).toContain('--color-brand: hsl(var(--brand));')
    expect(read('../../../CoachActivity/thread/CoachActivityThread.tsx')).toContain('data-coach-activity')
    expect(read('../../../CoachActivity/thread/ThreadGallery.tsx')).toContain('data-coach-activity')
  })
})

// DEV-356 item 2: every "… with Coach" line uses the small acorn face and muted semibold text, not the sparkle.
describe('Coach lines use the acorn style', () => {
  test('a Coach line has the acorn face, muted semibold text and no sparkle', () => {
    const html = renderToStaticMarkup(<CoachAskLine onAsk={noop}>Ask Coach for more ideas</CoachAskLine>)
    expect(html).toContain('data-coach-emote="idle"')
    expect(html).toContain('text-muted-foreground')
    expect(html).toContain('font-semibold')
    expect(html).not.toContain('<svg')
  })
  test('threshold section lines (Execution, Ask Coach for more ideas) use it', () => {
    const html = renderToStaticMarkup(<ThresholdCoachLine onAsk={noop}>Break a goal into steps with Coach</ThresholdCoachLine>)
    expect(html).toContain('data-coach-ask-line')
    expect(html).toContain('data-coach-emote="idle"')
  })
  test('the goal page lines use it', () => {
    expect(read('../../../Goals/learner/GoalPath.tsx')).toContain('<CoachAskLine')
    expect(read('../../../Goals/learner/OwnGoalChecklist.tsx')).toContain('<CoachAskLine')
  })
})

// DEV-356 item 3: when Coach offers to add a step, the chat shows the "ADD TO STAGE 1" card.
describe('the plan change card in chat', () => {
  test('has an eyebrow, the step title, and Add it / Not now', () => {
    const html = renderToStaticMarkup(<PlanChangeCard eyebrow="Add to stage 1" title="List what you've done" onAdd={noop} onDismiss={noop} />)
    expect(html).toContain('Add to stage 1')
    expect(html).toContain('List what you&#x27;ve done')
    expect(html).toContain('Add it')
    expect(html).toContain('Not now')
  })
  test('the eyebrow names the stage the step goes to', () => {
    const goal = { stages: [{ stage_uuid: 's1' }, { stage_uuid: 's2' }] } as any
    expect(addToLabel(goal, 's2')).toBe('Add to stage 2')
    expect(addToLabel(goal, '')).toBe('Add to your goal')
  })
  test('a card shows for each step Coach proposed in that turn, and only for proposed steps', () => {
    const events = [
      { kind: 'steps.proposed', payload: { operation: { steps: [{ local_id: 'a' }, { local_id: 'b' }] } } },
      { kind: 'stages.proposed', payload: { operation: { stages: [{ local_id: 'c' }] } } },
    ] as any
    expect(proposedStepIds(events)).toEqual(['a', 'b'])
  })
})

// DEV-356 (Henry's comment, 2026-12-09): the map's threshold tray is a plain surface, not the accent tint.
describe('the map threshold tray uses a surface color', () => {
  test('the tray and the frame round the current phase card are the solid secondary surface', async () => {
    const { TRAY_TINT, ThresholdTray } = await import('@components/Plans/compare/BranchRow')
    expect(TRAY_TINT).toBe('hsl(var(--secondary))')
    const html = renderToStaticMarkup(<ThresholdTray section={'communication' as any} onOpen={noop} />)
    expect(html).toContain('text-foreground')
    expect(html).toContain('text-muted-foreground')
    expect(html).toContain('bg-input')
    expect(html).toContain('bg-brand')
    expect(read('../../../Goals/phases/MapParts.tsx')).toContain('-mx-1.5 -mt-1.5 rounded-[28px] px-1.5 pt-1.5')
  })
})

// DEV-356 UT-80 fails: onboarding's phase card is flat and salmon, and the step sheet and phase page use Coach lines.
describe('UT-80: no raised edge, blue cover or sparkle left', () => {
  test("onboarding's Looks good buttons have no raised bottom edge and the phase cover follows the brand color", () => {
    const source = read('../../../Onboarding/Coach/WelcomeCards.tsx')
    expect(source).not.toContain('border-b-[5px]')
    expect(source).not.toContain('#3d7bdc')
    expect(source).toContain('hsl(var(--brand))')
  })
  test("the step sheet's Ask Coach, Ask Coach how to start and the empty phase page's Plan it with Coach are Coach lines", () => {
    for (const file of ['../../../Goals/steps/shared.tsx', '../../../Goals/steps/complete.tsx', '../../../Goals/phases/PhasePage.tsx']) {
      expect(read(file)).toContain('<CoachAskLine')
    }
    expect(read('../../../Goals/steps/shared.tsx')).not.toContain('Sparkles')
    expect(read('../../../Goals/steps/complete.tsx')).not.toContain('Sparkles')
  })
})

// DEV-361 (FEED-782): the goal page's "Coach is working with you" and "Ideas for this goal" lines use the acorn face too.
describe('the goal page has no sparkle left on its Coach lines', () => {
  test('Coach is working with you and Ideas for this goal show the Coach face', () => {
    for (const file of ['../../../Goals/learner/OwnGoalHeader.tsx', '../../../Goals/learner/OwnGoalChecklist.tsx', '../../../Goals/learner/GoalHeaderActions.tsx']) {
      const source = read(file)
      expect(source).toContain('<CoachFace')
      expect(/<Sparkles? [^>]*\/>\{tr\('goals\.(goal_header_actions\.coach_is_working_with_you|own_goal\.ideas)'/.test(source)).toBe(false)
    }
  })
})

// DEV-361: every Coach line on the goal page shows the Coach face, including the header menu's Plan with Coach.
describe('DEV-361: the goal header menu’s Plan with Coach and the Coach bar show the Coach face, not the sparkle', () => {
  test('GoalHeaderActions has no sparkle left', () => {
    expect(/<Sparkles?\b/.test(read('../../../Goals/learner/GoalHeaderActions.tsx'))).toBe(false)
  })
  test('the Coach bar under the goal header ("Ready for a first step?") shows the Coach face', () => {
    const bar = read('../../../Goals/coach/CoachNotes.tsx').split('export function GoalCoachBar')[1].split('function NoteCard')[0]
    expect(bar).toContain('<CoachFace')
    expect(/<Sparkles?\b/.test(bar)).toBe(false)
  })
})

// DEV-382 (FEED-784): the Coach panel's "What to do next" Coach note and Coach's notes cards show the Coach face, not the sparkle.
describe('DEV-382: Coach notes in the Coach panel show the Coach face', () => {
  test("Coach's notes cards (NoteCard) show the Coach face", () => {
    const card = read('../../../Goals/coach/CoachNotes.tsx').split('function NoteCard')[1].split('export function CoachNoteCards')[0]
    expect(card).toContain('<CoachFace')
    expect(/<Sparkles?\b/.test(card)).toBe(false)
  })
  test('the "What to do next" card for a Coach note shows the Coach face', () => {
    const stack = read('../../home/HubHomeStack.tsx')
    expect(stack).toContain("action.kind === 'coach_note' ? <CoachFace")
    expect(/<Sparkles?\b/.test(stack)).toBe(false)
  })
})
