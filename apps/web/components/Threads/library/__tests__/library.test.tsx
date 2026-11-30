import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime'
import { ContextThreadRow } from '@components/Threads/library/ContextThreadRow'
import { StepItem } from '@components/Threads/library/StepItem'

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
