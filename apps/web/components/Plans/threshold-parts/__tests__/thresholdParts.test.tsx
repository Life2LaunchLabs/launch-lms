import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  BranchMarker, CheckInTracker, CompareTable, DetailRow, GoalEntryRow, LockedSections, OptionRow, QuestionRow, SectionExplainerBody, SectionHeader,
  SuggestedQuestionRow, THRESHOLD_SECTIONS, ThresholdExplainerBody, UnlockControl, sectionExplainer,
} from '@components/Plans/threshold-parts'

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const noop = () => {}

describe('D-34 unlock control', () => {
  test('names the section it opens and what the learner finished, in that section’s color', () => {
    const html = renderToStaticMarkup(<UnlockControl section="analysis" line="You’ve checked in 6 times. Ready to dig in?" onUnlock={noop} />)
    expect(text(html)).toBe('Unlock Analysis You’ve checked in 6 times. Ready to dig in?')
    expect(html).toContain('data-section="analysis"')
    expect(html).toContain('--th:#E89614')
  })
})

describe('D-35 section header', () => {
  test('shows the method term with only the actions it is given, each named', () => {
    const html = renderToStaticMarkup(<SectionHeader section="valuing" onExplain={noop} onMore={noop} />)
    expect(text(html)).toBe('Valuing')
    expect(html).toContain('aria-label="What is Valuing?"')
    expect(html).toContain('aria-label="More for Valuing"')
    expect(html).not.toContain('aria-label="Add')
    expect(renderToStaticMarkup(<SectionHeader section="analysis" onAdd={noop} addLabel="Add a question" />)).toContain('aria-label="Add a question"')
  })
})

describe('D-36 check-in tracker', () => {
  test('shows the newest check-ins that fit, oldest first, with their moods and dates', () => {
    const checkIns = ['Nov 1', 'Nov 5', 'Nov 9'].map((date, i) => ({ key: String(i), mood: (['worried', 'okay', 'hopeful'] as const)[i], date }))
    const html = renderToStaticMarkup(<CheckInTracker checkIns={checkIns} limit={2} onCheckIn={noop} />)
    expect(text(html)).toBe('Nov 5 Nov 9 Check in')
    expect(html).toContain('aria-label="Okay"')
    expect(html).toContain('aria-label="Hopeful"')
    expect(html).not.toContain('aria-label="Worried"')
  })

  test('with no check-ins it says how to start', () => {
    expect(text(renderToStaticMarkup(<CheckInTracker checkIns={[]} onCheckIn={() => {}} />))).toContain('Check in to start')
  })

  test('without a way to check in (read-only) there is no Check in button and no ask to check in', () => {
    const html = renderToStaticMarkup(<CheckInTracker checkIns={[]} />)
    expect(html.includes('<button')).toBe(false)
    expect(text(html)).toBe('No check-ins yet.')
  })
})

describe('D-37 question rows', () => {
  test('an answered question shows its answer; an open one from the phase shows how to fill it in', () => {
    expect(text(renderToStaticMarkup(<QuestionRow question="Paid while training?" answer="About $19/hr" />))).toBe('Paid while training? About $19/hr')
    const open = renderToStaticMarkup(<QuestionRow question="What do I spend now?" fromPhase="From senior year · Fill in my budget" />)
    expect(text(open)).toBe('What do I spend now? From senior year · Fill in my budget')
    expect(open).toContain('not answered yet')
  })

  test('a suggestion adds in one press', () => {
    expect(renderToStaticMarkup(<SuggestedQuestionRow question="How long is it?" onAdd={noop} />)).toContain('aria-label="Add the question: How long is it?"')
  })
})

describe('D-38 option row', () => {
  test('shows what changes, a line from the answers and the rank', () => {
    expect(text(renderToStaticMarkup(<OptionRow title="Electrician apprentice" changes="Move out, start earning" insight="Paid while training" rank="1st" />)))
      .toBe('Electrician apprentice Move out, start earning Paid while training 1st')
  })

  test('set aside, it is crossed out and says why instead', () => {
    const html = renderToStaticMarkup(<OptionRow title="Four-year university" changes="Move away" rank="4th" setAside="Costs more than my budget" />)
    expect(text(html)).toBe('Four-year university Costs more than my budget')
    expect(html).toContain('line-through')
  })
})

describe('D-39 goal entry row', () => {
  test('shows step progress, Done when finished, and a flag when it may no longer fit', () => {
    expect(text(renderToStaticMarkup(<GoalEntryRow title="Save $2,700" done={4} total={5} />))).toBe('Save $2,700 4 of 5 steps')
    expect(renderToStaticMarkup(<GoalEntryRow title="Save $2,700" done={4} total={5} />)).toContain('width:80%')
    expect(text(renderToStaticMarkup(<GoalEntryRow title="Math test" done={3} total={3} />))).toBe('Math test Done')
    expect(renderToStaticMarkup(<GoalEntryRow title="Bus pass" done={1} total={4} flag="May not fit Community college" />)).toContain('aria-label="Bus pass, 1 of 4 steps, May not fit Community college"')
  })
})

describe('D-40 section explainer', () => {
  test('every section has a question, what it is for and three tips', () => {
    for (const section of THRESHOLD_SECTIONS) {
      const copy = sectionExplainer(section)
      expect(copy.question.length > 0).toBe(true)
      expect(copy.tips).toHaveLength(3)
      const html = text(renderToStaticMarkup(<SectionExplainerBody section={section} onDone={noop} />))
      expect(html).toContain(copy.meaning)
      expect(html.endsWith('Got it')).toBe(true)
    }
  })

  test('the threshold explainer lists the five sections in order', () => {
    const html = text(renderToStaticMarkup(<ThresholdExplainerBody onDone={noop} />))
    const at = ['Communication', 'Analysis', 'Synthesis', 'Valuing', 'Execution'].map((name) => html.indexOf(`${name} `))
    expect(at.every((value, i) => value > 0 && (i === 0 || value > at[i - 1]))).toBe(true)
  })
})

describe('D-41 locked sections', () => {
  test('lists only the names, and nothing once all are open', () => {
    expect(text(renderToStaticMarkup(<LockedSections sections={['synthesis', 'valuing']} />))).toBe('Synthesis Valuing')
    expect(renderToStaticMarkup(<LockedSections sections={[]} />)).toBe('')
  })
})

describe('D-42 comparison table', () => {
  test('one column per option, a row per question, and a gap with Fill in', () => {
    const html = renderToStaticMarkup(<CompareTable options={[{ key: 'a', title: 'Apprentice', rank: '1st' }, { key: 'b', title: 'College' }]}
      rows={[{ key: 'money', label: 'Money a month', cells: ['+$1,950', '$140'] }, { key: 'gaps', label: 'Still to fill in', cells: ['All filled in', { gap: 'Where you’d live', onFill: noop }] }]} />)
    expect((html.match(/scope="col"/g) || []).length).toBe(2)
    expect(text(html)).toBe('1st Apprentice College Money a month +$1,950 $140 Still to fill in All filled in Where you’d live Fill in')
    expect(html).toContain('aria-label="Fill in Where you’d live for College"')
    expect(html).toContain('min-width:356px')
  })
})

describe('D-43 branch marker', () => {
  test('shows Threshold, the section the learner is in and x of 5, and says it opens the threshold', () => {
    const html = renderToStaticMarkup(<BranchMarker section="valuing" onOpen={noop} />)
    expect(text(html)).toBe('Threshold Valuing 4 of 5')
    expect(html).toContain('width:80%')
    expect(html).toContain('Open the threshold')
  })
})

describe('D-44 detail row', () => {
  test('a changed detail shows the current value struck through and the new one; a same one shows the current value', () => {
    const changed = renderToStaticMarkup(<DetailRow label="Dates" current="Sep 2026" next="Sep 2027" onOpen={noop} />)
    expect(text(changed)).toBe('Dates Sep 2026 Sep 2027')
    expect(changed).toContain('<s ')
    const same = renderToStaticMarkup(<DetailRow label="Money" current="$600" next="$600" onOpen={noop} />)
    expect(text(same)).toBe('Money $600')
    expect(same).not.toContain('<s ')
  })
})
