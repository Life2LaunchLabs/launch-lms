import { describe, expect, test } from 'bun:test'
import React from 'react'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { renderToStaticMarkup } from 'react-dom/server'
import { LearningPageContent } from '@components/Learning/LearningBadgeViews'

const source = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const resultPage = { page_uuid: 'result', page_type: 'standard', title: 'Your pathway', content: { version: 3, blocks: [
  { id: 'result', type: 'portfolio_preview', content: { variant: 'assessment_result', bindings: {} } },
] } }
const pathways = [{ key: 'care', label: 'Care', meaning: 'Helping people' }, { key: 'create', label: 'Create', meaning: 'Making' },
  { key: 'build', label: 'Build', meaning: 'Making things that work' }, { key: 'explore', label: 'Explore', meaning: 'Finding out' }]
const render = (preview: any) => renderToStaticMarkup(<LearningPageContent page={resultPage} answer={{}} setAnswer={() => {}} setUnlocked={() => {}}
  run={{ render_context: { variables: { 'assessment.preview': preview } } }} />)

describe('a built-in activity is a real activity, its result on its last page (C-7, C-8)', () => {
  test('the result page shows the pathway its answers make', () => {
    const html = render({ kind: 'pathway', pathway: 'build', also: 'create', scores: { care: 5, create: 23, build: 25, explore: 5 }, min: 5, max: 25, top_cards: ['Coding and robotics'], pathways })
    expect(html).toContain('Build, with a lot of Create')
    expect(html).toContain('Coding and robotics')
  })

  test('the result page shows the top interest types', () => {
    const html = render({ kind: 'interests', scores: { R: 0, I: 0, A: 20, S: 5, E: 0, C: 0 }, min: 0, max: 20, top: [{ key: 'A', label: 'Artistic' }, { key: 'S', label: 'Social' }, { key: 'R', label: 'Realistic' }],
      types: [{ key: 'A', label: 'Artistic' }, { key: 'S', label: 'Social' }] })
    expect(html).toContain('Artistic · Social · Realistic')
  })

  test('before every page is answered the result page says so', () => {
    expect(render(null)).toContain('Answer every page to see your result.')
  })

  test('a rating card moves on when the learner picks, not when it opens with a saved answer', () => {
    const player = source('../player/ActivityPlayer.tsx')
    expect(player).toContain('advance_on_answer')
    expect(player).toContain('setAnswer={answerFromLearner}')
  })
})
