import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Threshold } from '@services/life/thresholds'
import { AnalysisSection, CommunicationSection, ExecutionSection } from '../ThresholdSections'
import { goalViews } from '../thresholdModel'
import type { GoalSummary } from '@services/goals/types'
import { CelebrationAction } from '../ThresholdSheets'

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const noop = () => {}
const t = { check_ins: [] } as unknown as Threshold

describe('TR-15 each section offers Coach with one short prompt about its job', () => {
  test('Communication offers Coach when it is given a way to ask', () => {
    const html = renderToStaticMarkup(<CommunicationSection t={t} onExplain={noop} onCoach={noop} onCheckIn={noop} onOpenCheckIn={noop} />)
    expect(text(html)).toContain('Talk about how I feel with Coach')
  })

  test('Communication works without Coach, and the read-only view never offers it', () => {
    expect(text(renderToStaticMarkup(<CommunicationSection t={t} onExplain={noop} onCheckIn={noop} onOpenCheckIn={noop} />))).not.toContain('Coach')
    expect(text(renderToStaticMarkup(<CommunicationSection t={t} readOnly onExplain={noop} onCoach={noop} onCheckIn={noop} onOpenCheckIn={noop} />))).not.toContain('Coach')
  })
})

describe('TR-14 the celebration has a readable way on to the laid-out threshold', () => {
  test('the See my threshold button is dark text on white and not a direct child of the dialog, whose close-button style turns buttons white', () => {
    const html = renderToStaticMarkup(<CelebrationAction onDone={noop} />)
    expect(html.startsWith('<div')).toBe(true)
    expect(html).toContain('bg-white')
    expect(html).toContain('text-[#10191e]')
    expect(text(html)).toBe('See my threshold')
  })
})

describe('DEV-362 the read-only threshold has nothing that looks tappable and does nothing', () => {
  const shared = { check_ins: [], questions: [{ id: 'q1', text: 'How much is rent?', answer: null }], from_phase: [], suggested: [] } as unknown as Threshold

  test('Communication offers Check in only to the owner', () => {
    expect(text(renderToStaticMarkup(<CommunicationSection t={shared} onExplain={noop} onCheckIn={noop} onOpenCheckIn={noop} />))).toContain('Check in')
    expect(text(renderToStaticMarkup(<CommunicationSection t={shared} readOnly onExplain={noop} onCheckIn={noop} onOpenCheckIn={noop} />))).not.toContain('Check in')
  })

  test('question and goal rows are plain rows, not buttons, in the read-only view', () => {
    const owner = renderToStaticMarkup(<AnalysisSection t={shared} onExplain={noop} onAdd={noop} onOpenQuestion={noop} onFillPhase={noop} onAddSuggested={noop} phaseTitle="Senior year" />)
    const viewer = renderToStaticMarkup(<AnalysisSection t={shared} readOnly onExplain={noop} onAdd={noop} onOpenQuestion={noop} onFillPhase={noop} onAddSuggested={noop} phaseTitle="Senior year" />)
    expect(owner).toContain('<button type="button" data-th=""')
    expect(viewer).toContain('How much is rent?')
    expect(viewer.includes('<button type="button" data-th=""')).toBe(false)
    const goal = { goal_uuid: 'g', title: 'Finish my FAFSA', done: 0, total: 2, flagged: false }
    const goals = renderToStaticMarkup(<ExecutionSection goals={[goal]} before="Jun 2027" waiting={0} toFill={0} readOnly onExplain={noop} onAdd={noop} onOpenGoal={noop} />)
    expect(text(goals)).toContain('Finish my FAFSA')
    expect(goals.includes('<button type="button" data-th=""')).toBe(false)
  })

  test('a goal the viewer can’t read is left out, never a row without a name', () => {
    const entries = [{ goal_uuid: 'mine', flagged: false }, { goal_uuid: 'hidden', flagged: true }]
    const summaries = [{ goal_uuid: 'mine', title: 'Finish my FAFSA', progress: { done: 1, total: 2 } }] as unknown as GoalSummary[]
    expect(goalViews(entries, summaries)).toEqual([{ goal_uuid: 'mine', title: 'Finish my FAFSA', done: 1, total: 2, flagged: false }])
    expect(goalViews(entries, [])).toEqual([])
    expect(text(renderToStaticMarkup(<ExecutionSection goals={[]} before="" waiting={0} toFill={0} readOnly onExplain={noop} onAdd={noop} onOpenGoal={noop} />))).toContain('No goals to show.')
  })
})
