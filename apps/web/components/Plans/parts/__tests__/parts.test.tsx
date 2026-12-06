import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ActionToast, AddPartChip, FinishStageBar, OutcomeRow, PlanHeader, PlanStageDivider, PlanStageHeader, PlanStepCard, StepPartRow, UpChip } from '@components/Plans/parts'

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const noop = () => {}

describe('D-1 plan step card', () => {
  test('Up next and sent back carry their label above the card and open the step', () => {
    const up = renderToStaticMarkup(<PlanStepCard state="up-next" title="Visit a fair" meta="Photo · Note" onOpen={noop} />)
    expect(text(up)).toContain('Up next Visit a fair Photo · Note')
    expect(up).toContain('<button')
    expect(text(renderToStaticMarkup(<PlanStepCard state="sent-back" title="Essay" meta="Ms. Rivera: add a source" onOpen={noop} />))).toContain('Needs another look Essay')
  })

  test('a check-only step is completed from the card, with a named button', () => {
    const html = renderToStaticMarkup(<PlanStepCard state="check-only" title="Read the guide" onCheck={noop} />)
    expect(html).toContain('aria-label="Mark Read the guide done"')
    expect(html.match(/<button/g)?.length).toBe(1)
  })

  test('done is struck through in place with a green check; a locked step does not open', () => {
    const done = renderToStaticMarkup(<PlanStepCard state="done" title="Resume" onOpen={noop} />)
    expect(done).toContain('line-through')
    expect(done).toContain('aria-label="Done"')
    expect(renderToStaticMarkup(<PlanStepCard state="locked" title="X" onOpen={noop} />)).not.toContain('<button')
  })

  test('done and waiting open to show what was handed in, without the caret of a step with something to do', () => {
    for (const state of ['done', 'waiting'] as const) {
      const html = renderToStaticMarkup(<PlanStepCard state={state} title="X" onOpen={noop} />)
      expect(html).toContain('<button')
      expect(html).not.toContain('data-caret')
    }
    expect(renderToStaticMarkup(<PlanStepCard state="has-parts" title="X" onOpen={noop} />)).toContain('data-caret')
  })

  test('the node and Up next take the plan color, falling back to the brand', () => {
    expect(renderToStaticMarkup(<PlanStepCard state="up-next" title="X" />)).toContain('var(--plan-face,hsl(var(--brand)))')
  })
})

describe('D-2 to D-4 plan path bars', () => {
  test('the stage divider names the stage between two lines, and takes the sticky placement it is given', () => {
    const html = renderToStaticMarkup(<PlanStageDivider label="Stage 1" name="Get ready" className="sticky top-0" end={<button type="button">More</button>} />)
    expect(text(html)).toBe('Stage 1 Get ready More')
    expect(html).toContain('class="pb-1.5 pt-[18px] sticky top-0"')
    // The heading is the stage's name alone, so the stage can be found by its name.
    expect(html).toContain('tracking-[-0.02em] text-foreground">Get ready</h2>')
    expect(html.match(/h-px flex-1 bg-border/g)?.length).toBe(2)
    expect(renderToStaticMarkup(<PlanStageDivider name="Later" quiet />)).toContain('text-muted-foreground')
  })

  test('the staff path stage header counts done steps and opens the stage details', () => {
    const html = renderToStaticMarkup(<PlanStageHeader number={1} name="Pick my piece" done={2} total={4} onDetails={noop} />)
    expect(text(html)).toContain('Stage 1 · 2 of 4 done Pick my piece')
    expect(html).toContain('aria-label="Stage details"')
  })

  test('the finish stage bar is disabled until the stage is ready', () => {
    expect(renderToStaticMarkup(<FinishStageBar number={2} ready={false} />)).toContain('disabled=""')
    const ready = renderToStaticMarkup(<FinishStageBar number={2} ready onFinish={noop} />)
    expect(ready).not.toContain('disabled=""')
    expect(text(ready)).toBe('Finish stage 2')
  })

  test('the up chip counts the steps that need you and hides at zero', () => {
    expect(text(renderToStaticMarkup(<UpChip count={2} />))).toBe('2 steps need you')
    expect(text(renderToStaticMarkup(<UpChip count={1} />))).toBe('1 step needs you')
    expect(renderToStaticMarkup(<UpChip count={0} />)).toBe('')
  })
})

describe('D-33 plan header', () => {
  test('the phase name sits small over the centered goal title, with back on the left and the switcher on the right', () => {
    const html = renderToStaticMarkup(<PlanHeader eyebrow="Senior year" title="Get a summer job" onBack={noop} backLabel="Back to Senior year" end={<button type="button">Your goals</button>} />)
    expect(text(html)).toBe('Senior year Get a summer job Your goals')
    expect(html).toContain('aria-label="Back to Senior year"')
    expect(html).toContain('h-[104px]')
    expect(html).toContain('sm:h-[112px]')
    expect(html).not.toContain('progressbar')
  })

  test('the plan progress runs along the bottom edge: a faint white track and the done part solid white', () => {
    const html = renderToStaticMarkup(<PlanHeader title="Get a summer job" progress={{ done: 3, total: 12 }} />)
    expect(html).toContain('role="progressbar"')
    expect(html).toContain('aria-valuenow="25"')
    expect(html).toContain('aria-label="3 of 12 steps done"')
    expect(html).toContain('absolute inset-x-0 bottom-0 h-1 bg-white/25')
    expect(html).toContain('bg-white transition-[width] duration-500" style="width:25%"')
    expect(renderToStaticMarkup(<PlanHeader title="New" progress={{ done: 0, total: 0 }} />)).toContain('aria-valuenow="0"')
  })
})

describe('D-5 to D-8 step tray parts and toast', () => {
  test('a part says whether it is required until saved, then shows what was added and offers Change', () => {
    expect(text(renderToStaticMarkup(<StepPartRow kind="file" label="Resume" required onAction={noop} />))).toBe('Resume File · required Add')
    expect(text(renderToStaticMarkup(<StepPartRow kind="file" label="Resume" required={false} onAction={noop} />))).toContain('File · optional')
    const saved = renderToStaticMarkup(<StepPartRow kind="file" label="Resume" required saved="resume-v2.pdf" onAction={noop} />)
    expect(text(saved)).toBe('Resume resume-v2.pdf Change')
    expect(saved).toContain('aria-label="Change: Resume"')
  })

  test('add a part chips name each kind', () => {
    expect(['file', 'photo', 'text', 'check', 'tracker', 'date'].map((kind) => text(renderToStaticMarkup(<AddPartChip kind={kind as never} onAdd={noop} />)))).toEqual(['File', 'Photo', 'Written answer', 'Checkbox', 'Tracker', 'Due date'])
  })

  test('an outcome row never asks new or existing at setup', () => {
    const html = renderToStaticMarkup(<OutcomeRow kind="project" onRemove={noop} />)
    expect(text(html)).toBe('Portfolio project You choose new or existing when you finish')
    expect(html).toContain('aria-label="Remove Portfolio project"')
  })

  test('the toast has one action', () => {
    const html = renderToStaticMarkup(<ActionToast message="Added to your portfolio" actionLabel="View" onAction={noop} />)
    expect(text(html)).toBe('Added to your portfolio View')
    expect(html.match(/<button/g)?.length).toBe(1)
  })
})
