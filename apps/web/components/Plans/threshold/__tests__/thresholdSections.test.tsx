import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Threshold } from '@services/life/thresholds'
import { CommunicationSection } from '../ThresholdSections'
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
