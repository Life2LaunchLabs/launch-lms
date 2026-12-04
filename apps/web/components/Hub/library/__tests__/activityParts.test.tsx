import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { AnswerRow, BeatRow, CardGallery, Gauge, GalleryButton, MomentStyleTile, QuestionCard, QuestionChip, ResultLookPicker, WhoDecidesRow } from '@components/Hub/library'

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const noop = () => {}

describe('D-20 Beat row', () => {
  test('shows the kind and the title only, and marks the selected beat', () => {
    const html = renderToStaticMarkup(<BeatRow kind="ask" title="What do you think about most?" selected />)
    expect(html).toContain('data-beat-row="ask"')
    expect(html).toContain('aria-current="true"')
    expect(text(html)).toBe('What do you think about most?')
  })
})

describe('D-21 Answer row', () => {
  test('an answer on the card has a check; one not on it yet has none and can be dragged', () => {
    expect(renderToStaticMarkup(<AnswerRow question="How does the future feel?" answerType="Scale 1–5" onCard />)).toContain('aria-label="On the card"')
    const waiting = renderToStaticMarkup(<AnswerRow question="Who could you talk to?" answerType="Pick some" onDragStart={noop} />)
    expect(waiting).not.toContain('On the card')
    expect(waiting).toContain('draggable="true"')
  })
})

describe('D-22 Who-decides row', () => {
  test('names who decides: You, Coach, You or Coach, Learner', () => {
    expect(text(renderToStaticMarkup(<WhoDecidesRow title="The words in the script" decider="you" />))).toContain('You')
    expect(text(renderToStaticMarkup(<WhoDecidesRow title="Going back" decider="either" />))).toContain('You or Coach')
    expect(text(renderToStaticMarkup(<WhoDecidesRow title="Follow-ups" decider="coach" />))).toContain('Coach')
  })
})

describe('D-23 Question card', () => {
  test('says when the answer was filled in from the learner’s message, or updated by one', () => {
    expect(text(renderToStaticMarkup(<QuestionCard label="Pick up to 3" state="filled" onDone={noop} />))).toContain('Filled from your message')
    expect(text(renderToStaticMarkup(<QuestionCard label="Pick up to 3" state="updated" onDone={noop} />))).toContain('Updated from your message')
    expect(text(renderToStaticMarkup(<QuestionCard label="Pick up to 3" onDone={noop} />))).not.toContain('from your message')
  })
  test('has its own Done or Continue, and an own-words slot with Edit', () => {
    expect(text(renderToStaticMarkup(<QuestionCard label="Pick one" doneLabel="Continue" onDone={noop} />))).toContain('Continue')
    const own = text(renderToStaticMarkup(<QuestionCard label="Answer in your own words" state="own_words" quote="Someone my friends can count on" onEdit={noop} onDone={noop} />))
    expect(own).toContain('“Someone my friends can count on”')
    expect(own).toContain('Edit')
    expect(own).toContain('Done')
  })
  test('a chip Coach suggested from the message is marked until kept', () => {
    const chip = renderToStaticMarkup(<QuestionChip label="My dog" suggested />)
    expect(chip).toContain('data-suggested="true"')
    expect(chip).toContain('aria-checked="false"')
  })
})

describe('D-24 Result look picker', () => {
  test('offers only the looks that fit and names the ones turned off', () => {
    const html = renderToStaticMarkup(<ResultLookPicker fits={['gauge', 'number', 'bars']} value="gauge" onChange={noop} />)
    expect((html.match(/role="radio"/g) || []).length).toBe(3)
    expect(text(html)).toContain('Not offered for this answer: Chips, Their words.')
  })
})

describe('D-25 Gauge', () => {
  test('reads as value of max', () => {
    expect(renderToStaticMarkup(<Gauge value={4} max={5} />)).toContain('aria-label="4 of 5"')
  })
})

describe('D-26 Gallery button', () => {
  test('one card shows no count; more show the count', () => {
    expect(renderToStaticMarkup(<GalleryButton count={1} thumb="picture" />)).toContain('aria-label="Your card"')
    expect(renderToStaticMarkup(<GalleryButton count={4} />)).toContain('aria-label="Your cards, 4"')
  })
})

describe('D-31 Card gallery', () => {
  const cards = [
    { id: 'b', coachLine: 'How does the future feel?', content: <span>4 of 5</span>, onChange: noop },
    { id: 'a', coachLine: 'Quick idea first.', content: <span>picture</span> },
  ]
  test('newest first: index 0 is the newest card and reads as the last of the count', () => {
    const html = text(renderToStaticMarkup(<CardGallery cards={cards} index={0} onIndexChange={noop} />))
    expect(html).toContain('2 of 2')
    expect(html).toContain('How does the future feel?')
  })
  test('answered questions offer Change; other cards do not', () => {
    expect(text(renderToStaticMarkup(<CardGallery cards={cards} index={0} onIndexChange={noop} />))).toContain('Change')
    expect(text(renderToStaticMarkup(<CardGallery cards={cards} index={1} onIndexChange={noop} />))).not.toContain('Change')
  })
})

describe('D-32 Moment style tile', () => {
  test('Plain and Coach color', () => {
    expect(text(renderToStaticMarkup(<MomentStyleTile style="plain" />))).toBe('Plain')
    expect(renderToStaticMarkup(<MomentStyleTile style="coach" selected />)).toContain('aria-checked="true"')
  })
})
