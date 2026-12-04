import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { CalendarBlank } from '@phosphor-icons/react'
import { PhaseGoalHeader, PhaseHeader, PhaseStepCard, PlanningCard } from '@components/Plans/phase-parts'

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const noop = () => {}

describe('D-27 phase step card', () => {
  test('is tinted in the goal plan color, and needs attention turns its line red', () => {
    const plain = renderToStaticMarkup(<PhaseStepCard icon={CalendarBlank} title="Log 10 practice hours" meta="Due Fri" onOpen={noop} />)
    expect(text(plain)).toBe('Log 10 practice hours Due Fri')
    expect(plain).toContain('var(--plan-face,hsl(var(--brand))) 9%')
    expect(plain).not.toContain('text-late')
    expect(renderToStaticMarkup(<PhaseStepCard icon={CalendarBlank} title="X" meta="Overdue" attention />)).toContain('text-late')
  })
})

describe('D-28 phase goal header', () => {
  test('shows the goal with its progress and count, and names it for screen readers', () => {
    const html = renderToStaticMarkup(<PhaseGoalHeader name="Junior seminar" done={5} total={9} onOpen={noop} />)
    expect(text(html)).toBe('Junior seminar 5/9')
    expect(html).toContain('aria-label="Junior seminar, 5 of 9 steps done"')
    expect(html).toContain('width:56%')
  })
})

describe('D-29 phase planning card (PH-11 to PH-13)', () => {
  test('shows progress until done, then one line', () => {
    expect(text(renderToStaticMarkup(<PlanningCard area="budget" progress={{ done: 1, total: 4 }} />))).toBe('Budget 1/4')
    expect(text(renderToStaticMarkup(<PlanningCard area="budget" line="+$310/mo" />))).toBe('Budget +$310/mo')
  })

  test('Resources and Notes never show a bar', () => {
    expect(text(renderToStaticMarkup(<PlanningCard area="resources" progress={{ done: 1, total: 3 }} line="3 new" />))).toBe('Resources 3 new')
    expect(text(renderToStaticMarkup(<PlanningCard area="notes" line="2 notes" note="Ask about the pool job" />))).toBe('Ask about the pool job Notes 2 notes')
  })

  test('every area card is the same size', () => {
    for (const area of ['details', 'budget', 'next', 'resources', 'notes'] as const) expect(renderToStaticMarkup(<PlanningCard area={area} line="x" />)).toContain('h-[110px] w-[110px]')
  })
})

describe('D-30 phase header', () => {
  test('shows when, the name and details, with Map and edit over the photo', () => {
    const html = renderToStaticMarkup(<PhaseHeader title="Junior year" when="Now · 7 months left" detail="Portland, OR" onBack={noop} onMore={noop} />)
    expect(text(html)).toBe('Map Now · 7 months left Junior year Portland, OR')
    expect(html).toContain('aria-label="Edit this phase"')
    expect(html).toContain('<h1')
  })

  test('uses the learner photo when there is one', () => {
    expect(renderToStaticMarkup(<PhaseHeader title="X" photoUrl="/p.jpg" />)).toContain('src="/p.jpg"')
  })
})
