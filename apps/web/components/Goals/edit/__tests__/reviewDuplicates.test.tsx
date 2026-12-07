import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { HubStepChange } from '@services/hub/advisor'
import HubComposer from '@components/Hub/conversation/HubComposer'
import { latestChanges, twinsOf } from '../suggestionOverlap'

const from = { title: 'Look up what insurance costs', description: '', stage_title: 'Plan' }
const rename = (local_id: string, title: string): { change: HubStepChange } => ({ change: { local_id, reason: '', step_uuid: 'step_1', remove: false, title, description: '', from } })
const describeIt = (local_id: string): { change: HubStepChange } => ({ change: { local_id, reason: '', step_uuid: 'step_1', remove: false, title: '', description: 'Get three quotes.', from } })
const ids = (items: { change: HubStepChange }[]) => items.map((item) => item.change.local_id)

describe('DEV-326 one suggestion per field of a step', () => {
  test('two renames of one step show as one, the latest', () => {
    expect(ids(latestChanges([rename('a', 'Compare three insurance quotes for my car'), rename('b', 'Compare three car insurance quotes')]))).toEqual(['b'])
  })
  test('a rename and a description change on one step both show', () => {
    expect(ids(latestChanges([rename('a', 'Compare quotes'), describeIt('c')]))).toEqual(['a', 'c'])
  })
  test('keeping or dropping a rename takes its twin with it, but not a change to another field', () => {
    const all = [rename('a', 'Compare three insurance quotes for my car'), rename('b', 'Compare three car insurance quotes'), describeIt('c')]
    expect(twinsOf(all, 'b')).toEqual(['a'])
  })
  test('a change to another step is left alone', () => {
    const other = { change: { ...rename('d', 'Compare quotes').change, step_uuid: 'step_2' } }
    expect(twinsOf([rename('a', 'Compare quotes'), other], 'a')).toEqual([])
  })
})

describe('DEV-326 the review bar says Coach has ideas, not that objects changed', () => {
  const render = (count: number) => renderToStaticMarkup(<HubComposer orgslug="org" draft="" setDraft={() => {}} onSubmit={() => {}} onStop={() => {}} sending={false} loading={false} onHeightChange={() => {}}
    reviewItems={Array.from({ length: count }, (_, index) => ({ key: `k${index}`, label: `Step ${index}`, objectType: 'step', targetId: `t${index}` }))} onReview={() => {}} conversationStarted={false}
    contextResources={[]} onOpenTray={() => {}} libraryOpen={false} setLibraryOpen={() => {}} onAddResource={() => {}} />)
  test('four suggestions', () => {
    const html = render(4)
    expect(html).toContain('Coach has 4 ideas for your goal')
    expect(html).not.toContain('objects')
  })
  test('one suggestion', () => {
    expect(render(1)).toContain('Coach has an idea for your goal')
  })
})
