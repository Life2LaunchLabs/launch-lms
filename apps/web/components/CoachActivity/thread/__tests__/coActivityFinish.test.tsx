import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { StaffAnswers as Answers, Went } from '@services/coach/activityThread'
import { MadeMoment, WentBox } from '../Made'
import StaffAnswers from '../StaffAnswers'

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const noop = () => {}
const WENT: Went[] = [{ where: 'what_im_like', title: 'What I’m into', items: ['Drawing', 'Helping people'] }]

describe('CH-16 finishing says what it made and where it went', () => {
  test('Coach says it kept it, the box names the place and what’s in it, and Back to my plan leaves', () => {
    const html = text(renderToStaticMarkup(<MadeMoment eyebrow="What are you into? · Land a summer job" name="Maya" went={WENT} onLeave={noop} />))
    expect(html).toContain('Nice work, Maya! I put this in your portfolio')
    expect(html).toContain('Added to your portfolio')
    expect(html).toContain('What I’m into')
    expect(html).toContain('Helping people')
    expect(html).toContain('Back to my plan')
  })

  test('a project the step named gets its own box', () => {
    const html = text(renderToStaticMarkup(<WentBox went={[...WENT, { where: 'project', title: 'What I’m into', items: [] }]} />))
    expect(html).toContain('Added to your portfolio projects')
  })
})

describe('CH-19 staff see each question and answer, side questions and what it made', () => {
  const answers: Answers = {
    made_on: '2026-12-01T10:00:00',
    went: WENT,
    rows: [
      { kind: 'answer', number: 1, answer_type: 'pick_some', type: 'Pick some', question: 'When you lose track of time, what are you doing?', sentence: null, items: ['Drawing', 'Helping people'], note: null, picks: 3 },
      { kind: 'side', asked: 'do you need college for that?', reply: 'Usually yes. You can start now.' },
      { kind: 'answer', number: 2, answer_type: 'match', type: 'Match pairs', question: 'Which job uses each thing?', sentence: null, items: ['Drawing → Sign painter'], note: '1 of 3 paired', picks: null },
      { kind: 'answer', number: 3, answer_type: 'own_words', type: 'Typed', question: 'Anything else?', sentence: null, items: ['I help at church.'], note: null, picks: null },
    ],
  }
  const html = text(renderToStaticMarkup(<StaffAnswers title="What are you into?" goalTitle="Land a summer job" name="Maya" answers={answers} finishedOn="December 1" onBack={noop} />))

  test('each beat’s question and answer, in order', () => {
    expect(html).toContain('Beat 1 · Pick some · up to 3')
    expect(html).toContain('Drawing, Helping people')
    expect(html).toContain('Drawing → Sign painter')
    expect(html).toContain('1 of 3 paired')
    expect(html).toContain('“I help at church.”')
  })

  test('what the learner asked Coach on the side, marked as theirs', () => {
    expect(html).toContain('Asked Coach: “do you need college for that?”')
    expect(html).toContain('Asked by Maya')
  })

  test('what the activity made and where it went', () => {
    expect(html).toContain('Added to Maya’s portfolio')
    expect(html).toContain('What I’m into: Drawing, Helping people')
    expect(html).toContain('Finished December 1')
  })
})
