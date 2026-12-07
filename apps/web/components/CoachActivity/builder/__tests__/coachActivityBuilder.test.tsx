import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { AskBeat, CoachScript, MomentBeat, TeachBeat } from '@services/coach/activityScript'
import BeatCanvas, { MomentScreen } from '../BeatCanvas'
import CardEditor from '../CardEditor'
import { CoachBrief, whoDecides } from '../CoachTab'
import { beatKinds } from '../ScriptRail'
import { answer, answerText, done, progress, quickReply, say, start } from '../previewPlayer'
import { answersOf, blankCard, cardHeading, copyBeat, forSave, insertBeat, LOOKS, moveBeat, moveSection, newBeat, newSection, removeBeat, withAnswer } from '../script'
import ResultCard, { sampleAnswers } from '../../result/ResultCard'
import ResultMoment from '../../result/ResultMoment'
import { ResultAnswers, ResultCardEditor, ResultSectionSidebar } from '../ResultTab'

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const noop = () => {}
const actions = { copy: noop, remove: noop }

const moment: MomentBeat = { id: 'm1', kind: 'moment', title: 'Start', moment: 'start', style: 'coach', heading: 'My inner world', says: 'No wrong answers.', button: 'Let’s go', face: 'cheer' }
const teach: TeachBeat = { id: 't1', kind: 'teach', title: 'Your inner world', lines: ['Quick idea first.'], media: null, lines_after: ['Nobody sees it but you.'], background: 'Daydreams count.', quick_replies: [{ label: 'Makes sense', moves_on: true }, { label: 'Give me an example', moves_on: false }], moves_on_when_lands: true }
const ask: AskBeat = { id: 'a1', kind: 'ask', title: 'What they think about', lines: ['What do you think about most?'], card: { ...blankCard('pick_some'), choices: ['Friends', 'Music', 'The future'], max_picks: 3 }, lines_after: ['Next one’s quick, I promise.'] }
const words: AskBeat = { id: 'a2', kind: 'ask', title: 'Which matters most', lines: ['Which matters more to you right now?'], card: blankCard('own_words'), lines_after: [] }
const script: CoachScript = { beats: [moment, teach, ask, words], coach: { brief: '', side_questions: 'brief_return', cheers: 'at_most_one', quiet: 'nudge_once', draws_on: { name_school: true, plan_answers: true, told_before: false } }, result: { title: 'Your inner world', sections: [] } }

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

describe('DEV-327 a new beat goes after the selected beat, never after the End moment', () => {
  const end: MomentBeat = { ...moment, id: 'e1', title: 'The end', moment: 'end' }
  const beats = [moment, teach, end]
  test('with the Start moment selected, a new Ask goes right after it', () => {
    const [next, at] = insertBeat(beats, 0, words)
    expect(next.map((beat) => beat.id)).toEqual(['m1', 'a2', 't1', 'e1'])
    expect(at).toBe(1)
  })
  test('with the End moment selected, a new beat goes just before The end', () => {
    const [next, at] = insertBeat(beats, 2, words)
    expect(next.map((beat) => beat.id)).toEqual(['m1', 't1', 'a2', 'e1'])
    expect(at).toBe(2)
  })
  test('the last beat before The end gets the new beat after it, still before The end', () => {
    expect(insertBeat(beats, 1, words)[0].map((beat) => beat.id)).toEqual(['m1', 't1', 'a2', 'e1'])
  })
  test('a script with no End moment adds after the selected beat, and an empty script starts with it', () => {
    expect(insertBeat([moment, teach], 1, words)[0].map((beat) => beat.id)).toEqual(['m1', 't1', 'a2'])
    expect(insertBeat([], 0, words)).toEqual([[words], 0])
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

const feel: AskBeat = { id: 'f1', kind: 'ask', title: 'Future', lines: ['How does the future feel?'], card: { ...blankCard('scale'), comment: 'Why it feels that way' }, lines_after: [] }
const withResult = (sections: CoachScript['result']['sections']): CoachScript => ({ ...script, beats: [...script.beats, feel], result: { title: 'Your inner world', sections } })

describe('CH-86 the result editor is the result card, with sample answers', () => {
  test('a dropped answer adds a section in the look that fits its type, named by its question', () => {
    const rows = answersOf(withResult([]))
    const made = rows.map((row) => newSection(row))
    expect(made.map((section) => [section.answer, section.look])).toEqual([['a1', 'chips'], ['a2', 'words'], ['f1', 'gauge'], ['f1:comment', 'words']])
    expect(made[2].label).toBe('How does the future feel?')
  })
  test('sections are reordered on the card', () => {
    const [a, b, c] = answersOf(withResult([])).slice(0, 3).map((row) => newSection(row))
    expect(moveSection([a, b, c], 2, 0).map((s) => s.id)).toEqual([c.id, a.id, b.id])
    expect(moveSection([a, b, c], 0, 2).map((s) => s.id)).toEqual([b.id, a.id, c.id])
    expect(moveSection([a, b, c], 0, 3).map((s) => s.id)).toEqual([b.id, c.id, a.id])
  })
  test('the card shows sample answers, the answers beside it mark what is on it, and the drop zone waits at the end', () => {
    const sections = [{ id: 's1', label: 'On your mind', answer: 'a1', look: 'chips' as const, quote: null }]
    const shown = withResult(sections)
    const html = renderToStaticMarkup(<ResultCardEditor script={shown} answers={answersOf(shown)} selected={null} onSelect={noop} onChange={noop} />)
    expect(text(html)).toContain('Shown with sample answers')
    expect(text(html)).toContain('On your mind')
    expect(text(html)).toContain('Friends Music The future')
    expect(text(html)).toContain('Drop here to add a section')
    const rail = renderToStaticMarkup(<ResultAnswers answers={answersOf(shown)} onCard={new Set(['a1'])} onAdd={noop} />)
    expect(rail.match(/data-on-card="true"/g)).toHaveLength(1)
    expect(rail.match(/draggable="true"/g)).toHaveLength(4)
    expect(sampleAnswers(shown).f1).toBe(4)
  })
  test('a section whose question is taken out goes with it when saved', () => {
    const shown = withResult([{ id: 's1', label: '', answer: 'f1', look: 'gauge', quote: 'f1:comment' }, { id: 's2', label: '', answer: 'a2', look: 'words', quote: null }])
    const saved = forSave({ ...shown, beats: shown.beats.filter((beat) => beat.id !== 'a2') })
    expect(saved.result.sections.map((section) => section.id)).toEqual(['s1'])
    const noComment = forSave({ ...shown, beats: shown.beats.map((beat) => beat.id === 'f1' ? { ...feel, card: { ...feel.card, comment: '' } } : beat) })
    expect(noComment.result.sections[0].quote).toBe(null)
  })
})

describe('CH-87 a section’s settings', () => {
  const section = { id: 's1', label: 'How the future feels', answer: 'f1', look: 'gauge' as const, quote: 'f1:comment' }
  test('the sidebar has label, answer, look with the rest turned off, a quote and Remove', () => {
    const html = text(renderToStaticMarkup(<ResultSectionSidebar section={section} answers={answersOf(withResult([section]))} onChange={noop} onRemove={noop} />))
    for (const part of ['Label', 'Answer', 'Look', 'Gauge', 'Number', 'Bars', 'Not offered for this answer: Chips, Their words.', 'Add a quote', 'Remove section']) expect(html).toContain(part)
  })
  test('only looks that fit an answer are offered, and changing the answer keeps a look only if it fits', () => {
    expect(LOOKS.scale).toEqual(['gauge', 'number', 'bars'])
    expect(LOOKS.own_words).toEqual(['words'])
    const words = answersOf(withResult([])).find((row) => row.beat_id === 'a2')!
    expect(withAnswer(section, words)).toEqual({ ...section, answer: 'a2', look: 'words' })
  })
  test('a quote is only another answer in their own words', () => {
    const html = renderToStaticMarkup(<ResultSectionSidebar section={section} answers={answersOf(withResult([section]))} onChange={noop} onRemove={noop} />)
    const quote = html.slice(html.indexOf('Add a quote'))
    expect(quote).toContain('value="f1:comment"')
    expect(quote).toContain('value="a2"')
    expect(quote).not.toContain('value="a1"')
    expect(quote).not.toContain('value="f1"')
  })
  test('there are no settings for the card as a whole', () => {
    expect(text(renderToStaticMarkup(<ResultSectionSidebar section={undefined} answers={[]} onChange={noop} onRemove={noop} />))).toContain('Select a section on the card')
  })
})

describe('CH-89 the result on the end moment', () => {
  const sections = [{ id: 's1', label: 'On your mind', answer: 'a1', look: 'chips' as const, quote: null }, { id: 's2', label: 'How the future feels', answer: 'f1', look: 'gauge' as const, quote: 'f1:comment' }]
  test('the end moment shows the result made from their answers, with the gallery button', () => {
    const shown = withResult(sections)
    const card = <ResultCard result={shown.result} script={shown} answers={{ a1: ['Friends', 'The future'], f1: 4, 'f1:comment': 'kinda nervous about money' }} />
    const html = renderToStaticMarkup(<ResultMoment mode="ended" heading="Here’s your inner world" card={card} galleryCount={4} onGallery={noop} />)
    expect(text(html)).toContain('Friends The future')
    expect(text(html)).toContain('“kinda nervous about money”')
    expect(html).toContain('data-gallery-button="4"')
    expect(text(html)).toContain('Staff who work with you can see it')
    expect(text(html)).toContain('Done')
  })
  test('reopened, it offers Do it again and says the card stays until the new one is made', () => {
    const shown = withResult(sections)
    const html = text(renderToStaticMarkup(<ResultMoment mode="reopened" heading="Your inner world" madeOn="Dec 2" card={<ResultCard result={shown.result} script={shown} answers={{}} />} />))
    expect(html).toContain('Do it again')
    expect(html).toContain('this card stays until the new one is ready')
  })
})
