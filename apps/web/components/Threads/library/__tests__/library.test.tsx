import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime'
import { ContextThreadRow } from '@components/Threads/library/ContextThreadRow'
import { ActivityLine, ProgressLine, StatusDot, StepActivity, StepItem, SystemLine, stepDotState } from '@components/Threads/library/StepItem'

const router = { back() {}, forward() {}, refresh() {}, push() {}, replace() {}, prefetch() {} }
const render = (node: React.ReactNode) => renderToStaticMarkup(<AppRouterContext.Provider value={router as never}>{node}</AppRouterContext.Provider>)
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

describe('D-2 context thread row', () => {
  test('shows the thread with its context, latest line and unread state', () => {
    const html = render(<ContextThreadRow kind="plan" title="Senior portfolio" context="Lincoln High · Resume draft" latest={{ who: 'Ms. Rivera', text: 'Nice start!' }} time="20m" unread href="/connect/x" />)
    expect(text(html)).toContain('Senior portfolio 20m Lincoln High · Resume draft Ms. Rivera: Nice start! Unread')
    expect(html).toContain('aria-label="Senior portfolio, Plan, Unread"')
    expect(html).toContain('href="/connect/x"')
  })

  test('a read thread has no unread dot, and an empty one says so', () => {
    const html = render(<ContextThreadRow kind="inbox" title="Internship question" onOpen={() => {}} />)
    expect(html).not.toContain('Unread')
    expect(text(html)).toContain('Nothing here yet')
    expect(html).toContain('<button')
  })
})

describe('CN-16 a row names the room of a latest line from outside the Main thread', () => {
  test('a My team line shows the room in brackets before it', () => {
    const html = render(<ContextThreadRow kind="plan" title="Senior portfolio" context="Lincoln High" latest={{ who: 'Mom', text: 'Proud of you', room: 'My team' }} onOpen={() => {}} />)
    expect(text(html)).toContain('[My team] Mom: Proud of you')
  })

  test('a Main thread line shows as before', () => {
    const html = render(<ContextThreadRow kind="plan" title="Senior portfolio" context="Lincoln High" latest={{ who: 'Ms. Rivera', text: 'Nice start!', room: null }} onOpen={() => {}} />)
    expect(text(html)).toContain('Lincoln High Ms. Rivera: Nice start!')
    expect(text(html)).not.toContain('[')
  })
})

describe('D-1 step item', () => {
  test('learner variant: status, message count, new count, latest line and a way into the step', () => {
    const html = render(<StepItem title="Resume draft" status="changes" messages={20} unread={3} latest={{ who: 'Ms. Rivera', text: 'Robotics club would be perfect.' }} onOpen={() => {}} />)
    expect(text(html)).toContain('Resume draft 3 new Step · 20 messages · Changes requested')
    expect(text(html)).toContain('Ms. Rivera: Robotics club would be perfect.')
    expect(text(html)).toContain('Open the whole step')
  })

  test('group variant: done out of total, to review, past due, questions and the latest line', () => {
    const html = render(<StepItem variant="group" title="Resume draft" due="Due Dec 5" messages={12} done={12} total={30} toReview={6} pastDue={3} questions={2} latest={{ who: 'Maya', text: 'Can I use a template?' }} onOpen={() => {}} />)
    expect(text(html)).toContain('Resume draft Due Dec 5 · 12 messages 12 /30')
    expect(text(html)).toContain('Review 6 3 past due 2 questions')
    expect(html).toContain('aria-label="12 of 30 done, 6 to review, 3 past due"')
    expect(text(html)).toContain('Maya: Can I use a template?')
  })

  test('group variant hides counts that are zero', () => {
    const html = render(<StepItem variant="group" title="Pick 3 projects" messages={1} done={30} total={30} toReview={0} pastDue={0} />)
    expect(text(html)).not.toContain('Review')
    expect(text(html)).not.toContain('past due 0')
    expect(text(html)).toContain('1 message')
  })
})

describe('D-1 revised: one step item for a learner or a group', () => {
  const six = ['Show your strengths', 'What my assessments told me', 'Careers I’m curious about', 'My goals', 'Pick 3 projects', 'Reflection essay']
    .map((title, index) => ({ key: `s${index}`, title, state: 'done' as const, label: 'Finished', onOpen: () => {} }))

  test('steps that changed together sit in one card under who did what and when, the first three shown', () => {
    const html = render(<StepActivity event="Salah turned in 6 steps" time="8:38 AM" lines={six} />)
    expect(text(html)).toContain('Salah turned in 6 steps 8:38 AM')
    expect(text(html)).toContain('Show your strengths Finished')
    expect(text(html)).toContain('Careers I’m curious about Finished')
    expect(text(html)).not.toContain('My goals')
    expect(text(html)).toContain('Show 3 more')
    expect(html).toContain('aria-expanded="false"')
  })

  test('a short card shows every step and no Show more', () => {
    const html = render(<StepActivity event="You approved a step" time="8:47 AM" lines={[{ key: 'a', title: 'Plan your Extended Application', state: 'done', label: 'Approved', latest: 'Strong plan.' }]} />)
    expect(text(html)).toContain('Plan your Extended Application Approved Strong plan.')
    expect(text(html)).not.toContain('more')
  })

  test('a learner row and a group row look the same; the group adds a progress line', () => {
    const learner = render(<ActivityLine title="Resume draft" state="review" label="Turned in" latest="Here it is" onOpen={() => {}} />)
    const group = render(<ActivityLine title="Resume draft" state="review" label="6 to review" latest="Omar B. turned it in" progress={{ done: 12, total: 30, toReview: 6, pastDue: 3 }} onOpen={() => {}} />)
    expect(text(learner)).toBe('Resume draft Turned in Here it is')
    expect(text(group)).toBe('Resume draft 6 to review 12 of 30 done · 3 past due Omar B. turned it in')
    expect(group).toContain('aria-label="12 of 30 done, 6 to review, 3 past due"')
    expect(learner).not.toContain('role="img"')
  })

  test('status dots: done, to review, changes asked for, open', () => {
    expect(['completed', 'submitted', 'changes_requested', 'in_progress', 'not_started'].map(stepDotState)).toEqual(['done', 'review', 'changes', 'open', 'open'])
    expect(render(<StatusDot state="changes" />)).toContain('data-status-dot="changes"')
  })

  test('a system line is a dated line of plain text that can open to more', () => {
    expect(text(render(<SystemLine text="You approved it" time="8:47 AM" />))).toBe('You approved it · 8:47 AM')
    const names = render(<SystemLine text="6 learners turned it in" time="8:02–9:44 AM"><ul><li>Maya R.</li></ul></SystemLine>)
    expect(text(names)).toBe('6 learners turned it in · 8:02–9:44 AM Show')
    expect(render(<SystemLine text="6 learners turned it in" defaultOpen><ul><li>Maya R.</li></ul></SystemLine>)).toContain('Maya R.')
  })

  test('the thread header carries one thin progress line', () => {
    const html = render(<ProgressLine label="Plan progress" detail="12 of 16 steps" done={12} total={16} />)
    expect(text(html)).toBe('Plan progress 12 of 16 steps')
    expect(html).toContain('aria-label="12 of 16 done"')
  })
})
