import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { AskBeat, CoachScript, MomentBeat, TeachBeat } from '@services/coach/activityScript'
import BeatCanvas, { MomentScreen } from '../BeatCanvas'
import CardEditor from '../CardEditor'
import { CoachBrief, whoDecides } from '../CoachTab'
import { beatKinds } from '../ScriptRail'
import { answer, answerText, done, progress, quickReply, say, start } from '../previewPlayer'
import { answersOf, blankCard, cardHeading, copyBeat, forSave, moveBeat, newBeat, removeBeat } from '../script'

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const noop = () => {}
const actions = { copy: noop, remove: noop }

const moment: MomentBeat = { id: 'm1', kind: 'moment', title: 'Start', moment: 'start', style: 'coach', heading: 'My inner world', says: 'No wrong answers.', button: 'Let’s go', face: 'cheer' }
const teach: TeachBeat = { id: 't1', kind: 'teach', title: 'Your inner world', lines: ['Quick idea first.'], media: null, lines_after: ['Nobody sees it but you.'], background: 'Daydreams count.', quick_replies: [{ label: 'Makes sense', moves_on: true }, { label: 'Give me an example', moves_on: false }], moves_on_when_lands: true }
const ask: AskBeat = { id: 'a1', kind: 'ask', title: 'What they think about', lines: ['What do you think about most?'], card: { ...blankCard('pick_some'), choices: ['Friends', 'Music', 'The future'], max_picks: 3 }, lines_after: ['Next one’s quick, I promise.'] }
const words: AskBeat = { id: 'a2', kind: 'ask', title: 'Which matters most', lines: ['Which matters more to you right now?'], card: blankCard('own_words'), lines_after: [] }
const script: CoachScript = { beats: [moment, teach, ask, words], coach: { brief: '', side_questions: 'brief_return', cheers: 'at_most_one', quiet: 'nudge_once', draws_on: { name_school: true, plan_answers: true, told_before: false } }, result: {} }

describe('CH-70 the script of beats', () => {
  test('beats are added, reordered, copied and removed, top to bottom', () => {
    const moved = moveBeat(script.beats, 3, 1)
    expect(moved.map((beat) => beat.id)).toEqual(['m1', 'a2', 't1', 'a1'])
    const copied = copyBeat(script.beats, 1)
    expect(copied).toHaveLength(5)
    expect(copied[2].kind).toBe('teach')
    expect(copied[2].id).not.toBe('t1')
    expect(removeBeat(script.beats, 0).map((beat) => beat.id)).toEqual(['t1', 'a1', 'a2'])
    expect(new Set([newBeat('ask').id, newBeat('ask').id]).size).toBe(2)
  })
})

describe('CH-71 three beat kinds', () => {
  test('Add a beat offers Moment, Teach and Ask, and only Teach has a picture or video', () => {
    expect(beatKinds().map((kind) => kind.kind)).toEqual(['moment', 'teach', 'ask'])
    expect('media' in newBeat('teach')).toBe(true)
    expect('media' in newBeat('ask')).toBe(false)
    expect('media' in newBeat('moment')).toBe(false)
    expect(renderToStaticMarkup(<BeatCanvas beat={teach} onChange={noop} actions={actions} onPickMedia={noop} />)).toContain('Add a picture or video')
    expect(renderToStaticMarkup(<BeatCanvas beat={ask} onChange={noop} actions={actions} onPickMedia={noop} />)).not.toContain('picture or video')
  })
})

describe('CH-72 moments', () => {
  test('a moment has Coach’s face, a title, Coach’s words and one button, in plain or Coach color', () => {
    const html = renderToStaticMarkup(<MomentScreen beat={moment} />)
    expect(html).toContain('data-moment="coach"')
    expect(html.match(/<button/g)).toHaveLength(1)
    expect(text(html)).toContain('My inner world No wrong answers. Let’s go')
    expect(renderToStaticMarkup(<MomentScreen beat={{ ...moment, style: 'plain' }} />)).toContain('data-moment="plain"')
  })
})

describe('CH-76 Coach says the builder’s lines exactly', () => {
  test('lines are kept as written; only empty ones are left out, before and after the card', () => {
    const saved = forSave({ ...script, beats: [{ ...ask, lines: ['  Exactly this.  ', ''], lines_after: ['', 'After.'] }] }).beats[0] as AskBeat
    expect(saved.lines).toEqual(['  Exactly this.  '])
    expect(saved.lines_after).toEqual(['After.'])
    expect(text(renderToStaticMarkup(<BeatCanvas beat={ask} onChange={noop} actions={actions} onPickMedia={noop} />))).toContain('Coach says these exactly')
  })
})

describe('CH-78 an Ask beat’s card', () => {
  test('the middle shows the card as learners see it, with its own Done', () => {
    const html = renderToStaticMarkup(<CardEditor card={ask.card} onChange={noop} />)
    expect(text(html)).toContain('Pick up to 3')
    expect(html).toContain('value="Friends"')
    expect(text(html)).toContain('Done')
    expect(cardHeading(blankCard('own_words'))).toBe('Answer in your own words')
  })
  test('changing the type keeps the choices it can', () => {
    expect(blankCard('pick_one', ask.card).choices).toEqual(['Friends', 'Music', 'The future'])
    expect(blankCard('scale').scale?.steps).toBe(5)
  })
})

describe('CH-83 answers by their question', () => {
  test('each Ask beat’s answer is named by what Coach asks', () => {
    expect(answersOf(script)).toEqual([
      { beat_id: 'a1', question: 'What do you think about most?', type: 'pick_some' },
      { beat_id: 'a2', question: 'Which matters more to you right now?', type: 'own_words' },
    ])
  })
})

describe('CH-84 the Coach tab', () => {
  test('lists who decides what: the builder the words, the learner moving on, Coach the rest', () => {
    const rows = whoDecides()
    expect(rows.filter((row) => row.decider === 'you').map((row) => row.title)).toEqual(['The words in the script'])
    expect(rows.filter((row) => row.decider === 'learner').map((row) => row.title)).toEqual(['Moving on from a question'])
    expect(rows).toHaveLength(7)
    expect(text(renderToStaticMarkup(<CoachBrief coach={script.coach} onChange={noop} />))).toContain('never see it')
  })
})

describe('CH-90 Preview plays the script as a sample learner, in the browser', () => {
  test('a moment shows alone; its button brings a Teach beat’s lines; a quick reply that moves on brings the next beat', () => {
    let state = start(script)
    expect(state.at).toBe(0)
    expect(state.thread).toHaveLength(0)
    state = done(script, state)
    expect(state.thread.map((item) => item.kind)).toEqual(['coach', 'coach'])
    const asked = quickReply(script, state, 'Give me an example', false)
    expect(asked.at).toBe(1)
    state = quickReply(script, state, 'Makes sense', true)
    expect(state.at).toBe(2)
    expect(state.thread.at(-1)).toEqual({ id: state.thread.at(-1)?.id || '', kind: 'card', beatId: 'a1' })
  })
  test('answering fills the card but only Done moves on; answers fill in as they play', () => {
    let state = { ...start(script), at: 2 }
    state = answer(state, 'a1', ['Friends'])
    expect(state.at).toBe(2)
    expect(answerText(state.answers.a1)).toBe('Friends')
    expect(progress(script, state)).toBe(0)
    state = done(script, state)
    expect(state.at).toBe(3)
    expect(progress(script, state)).toBe(0.5)
  })
  test('the chat fills an own-words card with the learner’s words, and a pick card with the choices they named', () => {
    const own = say(script, { ...start(script), at: 3 }, 'Honestly my friends')
    expect(own.answers.a2).toBe('Honestly my friends')
    expect(own.thread.at(-1)).toEqual({ id: own.thread.at(-1)?.id || '', kind: 'card', beatId: 'a2', filled: true })
    const picked = say(script, { ...start(script), at: 2 }, 'mostly music and the future')
    expect(picked.answers.a1).toEqual(['Music', 'The future'])
  })
})
