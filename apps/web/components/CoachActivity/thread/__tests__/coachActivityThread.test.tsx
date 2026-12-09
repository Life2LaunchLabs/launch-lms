import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { AskBeat, CoachScript, TeachBeat } from '@services/coach/activityScript'
import type { ThreadEntry, ThreadState } from '@services/coach/activityThread'
import PreviewCard from '../../builder/PreviewCard'
import { blankCard } from '../../builder/script'
import { chatPlaceholder, currentBeat, galleryEntries, latestFace, liveCardEntry } from '../threadModel'

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const noop = () => {}

const teach: TeachBeat = { id: 'idea', kind: 'teach', title: 'Your inner world', lines: ['Quick idea first.'], media: { kind: 'picture', url: '/images/bubbles.png', alt: 'Bubbles' }, lines_after: [], background: '', quick_replies: [], moves_on_when_lands: true }
const pick: AskBeat = { id: 'think', kind: 'ask', title: 'Think', lines: ['What do you think about most?'], card: { ...blankCard('pick_some'), choices: ['Friends', 'Music'], max_picks: 2 }, lines_after: [] }
const words: AskBeat = { id: 'words', kind: 'ask', title: 'Words', lines: ['Which matters more to you right now?'], card: blankCard('own_words'), lines_after: [] }
const script: CoachScript = { beats: [teach, pick, words], coach: { brief: '', side_questions: 'brief_return', cheers: 'at_most_one', quiet: 'nudge_once', draws_on: { name_school: true, plan_answers: true, told_before: false } }, result: { title: '', sections: [] } }

const thread: ThreadEntry[] = [
  { id: 't1', kind: 'coach', text: 'Quick idea first.', face: 'talk' },
  { id: 't2', kind: 'media', beat_id: 'idea' },
  { id: 't3', kind: 'coach', text: 'What do you think about most?', face: 'curious' },
  { id: 't4', kind: 'card', beat_id: 'think' },
  { id: 't5', kind: 'learner', text: 'can i see that picture again?' },
  { id: 't6', kind: 'coach', text: 'Sure, here it is.', face: 'cheer' },
  { id: 't7', kind: 'media', beat_id: 'idea' },
]
const state = (at: number, entries = thread): ThreadState => ({ at, finished: false, thread: entries, answers: {}, progress: 0 })

describe('CH-82 the gallery button shows the pile, topped with the latest card', () => {
  test('gallery order is thread order, so a card that comes down again becomes the latest', () => {
    const entries = galleryEntries(thread)
    expect(entries.map((entry) => entry.beatId)).toEqual(['idea', 'think'])
    expect(entries[0].entryId).toBe('t7')
  })
})

describe('CH-88 each card in the gallery shows the Coach message that came with it', () => {
  test('the message is the last one Coach said before the card came down', () => {
    const [picture, card] = galleryEntries(thread)
    expect(picture.coachLine).toBe('Sure, here it is.')
    expect(picture.face).toBe('cheer')
    expect(card.coachLine).toBe('What do you think about most?')
  })
})

describe('CH-74 Coach sits at the top with the face of its latest message', () => {
  test('the face follows Coach’s latest message', () => {
    expect(latestFace(thread)).toBe('cheer')
    expect(latestFace([])).toBe('idle')
  })
})

describe('CH-79 only the live card moves the beat on', () => {
  test('the live card is the last time the current beat’s card came down', () => {
    const again: ThreadEntry[] = [...thread, { id: 't8', kind: 'card', beat_id: 'think', mark: 'filled' }]
    expect(liveCardEntry(script, state(1, again))).toBe('t8')
    expect(liveCardEntry(script, state(0))).toBe(undefined)
    expect(currentBeat(script, { ...state(1), finished: true })).toBe(undefined)
  })
})

describe('CH-75 the chat bar is always there during Teach and Ask beats', () => {
  test('it says to answer an own-words card there, and that a pick can be told to Coach', () => {
    expect(chatPlaceholder(words)).toBe('Type your answer')
    expect(chatPlaceholder(pick)).toBe('Or just tell me')
    expect(chatPlaceholder(teach)).toBe('Message Coach')
    expect(chatPlaceholder({ ...pick, card: { ...pick.card, coach_can_fill: false } })).toBe('Message Coach')
  })
})

describe('CH-80, CH-81 a card filled from the chat', () => {
  test('an own-words card shows where the answer will appear until there is one', () => {
    expect(text(renderToStaticMarkup(<PreviewCard beat={words} value={undefined} live onAnswer={noop} onDone={noop} />))).toContain('Type below. Your answer shows up here.')
  })

  test('filled, it quotes their words, says it was filled from their message and offers Edit and Done', () => {
    const html = renderToStaticMarkup(<PreviewCard beat={words} value="I want to be someone my friends can count on" mark="filled" live onAnswer={noop} onDone={noop} />)
    expect(text(html)).toContain('Filled from your message')
    expect(text(html)).toContain('“I want to be someone my friends can count on”')
    expect(text(html)).toContain('Edit')
    expect(text(html)).toContain('Done')
  })

  test('a pick card filled from the chat shows the option the learner added beside the card’s choices', () => {
    const html = renderToStaticMarkup(<PreviewCard beat={{ ...pick, card: { ...pick.card, own_options: true } }} value={['Music', 'Welding pipes']} mark="filled" live onAnswer={noop} onDone={noop} />)
    expect(text(html)).toContain('Filled from your message')
    expect(text(html)).toContain('Welding pipes')
    expect(text(html)).toContain('Friends')
  })

  test('a card changed from the gallery comes down marked Updated (CH-91)', () => {
    const html = renderToStaticMarkup(<PreviewCard beat={pick} value={['Music']} mark="updated" live={false} onAnswer={noop} onDone={noop} />)
    expect(text(html)).toContain('Updated from your message')
    expect(html).not.toContain('>Done<')
  })
})

describe('a new turn comes to the top of the thread (Henry, 2026-12-08)', () => {
  test('it starts at what the learner said, else at Coach’s first new line', () => {
    const { anchorOf } = require('../useThreadReveal') as typeof import('../useThreadReveal')
    expect(anchorOf(thread, 4)).toBe('t5')  // they asked, so their message leads the turn
    expect(anchorOf(thread, 2)).toBe('t3')  // a card's Done: Coach's next line goes to the top
    expect(anchorOf(thread, 6)).toBe('t7')
    expect(anchorOf(thread, 7)).toBe(undefined)
  })
})
