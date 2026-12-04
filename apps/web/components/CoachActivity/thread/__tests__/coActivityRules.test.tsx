import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { MomentBeat } from '@services/coach/activityScript'
import { MomentScreen } from '../../builder/BeatCanvas'
import { BlanksBody, MatchBody } from '../../builder/MatchBlanksBody'
import { blankCard } from '../../builder/script'
import { LineActions, LookCard } from '../ThreadExtras'

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const noop = () => {}

describe('CH-11 a coach activity always shows its name and the goal it belongs to', () => {
  test('a moment shows them too, not only the thread', () => {
    const beat: MomentBeat = { id: 'start', kind: 'moment', moment: 'start', style: 'plain', heading: 'What are you into?', says: '', button: 'Let’s go', face: 'cheer', title: '' } as MomentBeat
    expect(text(renderToStaticMarkup(<MomentScreen beat={beat} eyebrow="What are you into? · Land a summer job" />))).toContain('What are you into? · Land a summer job')
  })
})

describe('CH-13 Coach may show one thing to look at', () => {
  test('it shows the resource’s title and kind and opens its page', () => {
    const html = renderToStaticMarkup(<LookCard orgslug="school" resource={{ resource_uuid: 'resource_abc', title: 'A day as an art therapist', resource_type: 'video' }} />)
    expect(text(html)).toContain('A day as an art therapist')
    expect(text(html)).toContain('video')
    expect(html).toContain('abc')
  })
})

describe('CH-14 a side question offers Tell me more and Back to the activity', () => {
  test('both show after Coach’s answer', () => {
    const html = text(renderToStaticMarkup(<LineActions failed={false} more busy={false} onRetry={noop} onSkip={noop} onMore={noop} onBack={noop} />))
    expect(html).toContain('Tell me more')
    expect(html).toContain('Back to the activity')
  })
})

describe('CH-17 when Coach can’t respond, it offers Try again or Skip this part', () => {
  test('both show after the line that says so', () => {
    const html = text(renderToStaticMarkup(<LineActions failed more={false} busy={false} onRetry={noop} onSkip={noop} onMore={noop} onBack={noop} />))
    expect(html).toContain('Try again')
    expect(html).toContain('Skip this part')
  })
})

describe('CH-18 match pairs and fill the blanks', () => {
  test('a pair shows the same number on both sides', () => {
    const card = { ...blankCard('match'), pairs: [{ left: 'Drawing', right: 'Sign painter' }, { left: 'Helping people', right: 'Camp counselor' }] }
    const html = renderToStaticMarkup(<MatchBody card={card} picked={{ Drawing: 'Sign painter' }} live onAnswer={noop} />)
    expect(html.match(/Pair 1/g)?.length).toBe(2)
    expect(text(html)).toContain('Start over')
  })

  test('a blank shows a typed word, and the card offers to type one while a gap is open', () => {
    const card = { ...blankCard('blanks'), sentence: 'A good summer job lets me ___ and ___.', words: ['help people', 'be outside'] }
    const html = text(renderToStaticMarkup(<BlanksBody card={card} slots={['Blank 1', 'Blank 2']} picked={{ 'Blank 1': 'work with animals' }} live onAnswer={noop} />))
    expect(html).toContain('work with animals')
    expect(html).toContain('Put it in')
  })
})
