import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Threshold } from '@services/life/thresholds'
import { AnalysisSection, CommunicationSection, ExecutionSection } from '../ThresholdSections'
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
  const shared = { check_ins: [{ id: 'c1', mood: 'okay', on: '2026-12-01', note: '' }], questions: [{ id: 'q1', text: 'Do apprentices get paid?', answer: 'Yes' }], from_phase: [], suggested: [] } as unknown as Threshold

  test('Communication shows no Check in button when read-only', () => {
    expect(text(renderToStaticMarkup(<CommunicationSection t={shared} onExplain={noop} onCheckIn={noop} onOpenCheckIn={noop} />))).toContain('Check in')
    const html = renderToStaticMarkup(<CommunicationSection t={shared} readOnly onExplain={noop} onCheckIn={noop} onOpenCheckIn={noop} />)
    expect(text(html)).not.toContain('Check in')
  })

  test('question rows are plain rows, not buttons, when read-only', () => {
    const own = renderToStaticMarkup(<AnalysisSection t={shared} phaseTitle="Senior year" onExplain={noop} onAdd={noop} onOpenQuestion={noop} onFillPhase={noop} onAddSuggested={noop} />)
    expect(own).toContain('<button type="button" data-th=""')
    const html = renderToStaticMarkup(<AnalysisSection t={shared} readOnly phaseTitle="Senior year" onExplain={noop} onAdd={noop} onOpenQuestion={noop} onFillPhase={noop} onAddSuggested={noop} />)
    expect(text(html)).toContain('Do apprentices get paid?')
    expect(html).not.toContain('<button type="button" data-th=""')
  })

  test('Execution with no goals the viewer may see shows no goal row and no flag', () => {
    const html = renderToStaticMarkup(<ExecutionSection goals={[]} readOnly before="Jun 2027" waiting={0} toFill={0} onExplain={noop} onAdd={noop} onOpenGoal={noop} nextHref={null} />)
    expect(text(html)).not.toContain('steps')
    expect(text(html)).not.toContain('Does it still fit?')
    expect(text(html)).toContain('only theirs to see')
  })
})
