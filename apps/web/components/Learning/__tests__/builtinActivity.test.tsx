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
const render = (preview: any) => renderToStaticMarkup(<LearningPageContent page={resultPage} answer={{}} setAnswer={() => {}} setUnlocked={() => {}}
  run={{ render_context: { variables: { 'assessment.preview': preview } } }} />)

describe('a built-in activity is a real activity, its result on its last page (C-7, C-8)', () => {
  test('the result page shows the pathway card the portfolio will show', () => {
    const html = render({ kind: 'pathway', result: { kind: 'pathway', name: 'Pathway', summary: 'Build, with a lot of Create', source: 'pathway_profiler', taken_on: '2026-12', visibility: 'public',
      data: { template: 'pathway', scores: { care: 5, create: 23, build: 25, explore: 5 }, min: 5, max: 25, pathway: 'build', also: 'create' } } })
    expect(html).toContain('data-result-card')
    expect(html).toContain('data-pathway-bars')
    expect(html).toContain('Build, with a lot of Create')
  })

  test('the result page shows the interests as the RIASEC web, the same card as What I’m like', () => {
    const html = render({ kind: 'interests', result: { kind: 'interests', name: 'Interests (RIASEC)', summary: 'Artistic · Social · Realistic', source: 'interest_quiz', taken_on: '2026-12', visibility: 'public',
      data: { template: 'riasec', scores: { R: 4, I: 0, A: 20, S: 5, E: 0, C: 0 }, max: 20 } } })
    expect(html).toContain('data-result-card')
    expect(html).toContain('<svg')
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
