import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { FileText } from '@phosphor-icons/react'
import { BuilderStepRow, FIELD_BOX, LabeledField, Segmented, ToggleRow } from '@components/Plans/builder-parts'

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const noop = () => {}

describe('D-16 plan builder step row', () => {
  test('PB-20 the row shows the parts summary and staff settings at a glance', () => {
    const html = renderToStaticMarkup(<BuilderStepRow icon={FileText} title="Draft your resume" summary="File · Written answer · due week 2" marks={['staff', 'reviewed', 'outcome', 'confirm']} onOpen={noop} />)
    expect(text(html)).toContain('Draft your resume File · Written answer · due week 2')
    for (const mark of ['Staff marks done', 'Reviewed', 'Portfolio', 'Check']) expect(text(html)).toContain(mark)
  })

  test('the selected row is outlined in the plan color and marked current; an activity gets a solid tile', () => {
    const selected = renderToStaticMarkup(<BuilderStepRow icon={FileText} title="X" selected onOpen={noop} />)
    expect(selected).toContain('aria-current="true"')
    expect(selected).toContain('border-color:var(--plan-face,hsl(var(--brand)))')
    expect(renderToStaticMarkup(<BuilderStepRow icon={FileText} title="X" activity />)).toContain('background:var(--plan-face,hsl(var(--brand)));color:var(--plan-face-ink')
  })
})

describe('D-17 to D-19 builder controls', () => {
  test('a toggle row labels its switch and says what it does', () => {
    const html = renderToStaticMarkup(<ToggleRow label="Review before it counts" detail="Staff approve it before it counts as done" checked onChange={noop} />)
    expect(text(html)).toBe('Review before it counts Staff approve it before it counts as done')
    expect(html).toContain('role="switch"')
    expect(html).toContain('aria-checked="true"')
    expect(html.match(/for="([^"]+)"/)?.[1]).toBe(html.match(/role="switch"[^>]*id="([^"]+)"|id="([^"]+)"[^>]*role="switch"/)?.slice(1).find(Boolean))
  })

  test('the segmented control is a two-option radio group', () => {
    const html = renderToStaticMarkup(<Segmented label="Who marks it done" options={[{ value: 'learner', label: 'The learner' }, { value: 'staff', label: 'Staff' }] as const} value="staff" onChange={noop} />)
    expect(html).toContain('role="radiogroup"')
    expect(html.match(/role="radio"/g)?.length).toBe(2)
    expect(/aria-checked="true"[^>]*>Staff</.test(html)).toBe(true)
  })

  test('a labeled field ties its label to the input', () => {
    const html = renderToStaticMarkup(<LabeledField label="Notes for reviewers">{(id) => <input id={id} className={FIELD_BOX} />}</LabeledField>)
    const id = html.match(/for="([^"]+)"/)?.[1]
    expect(id && html.includes(`id="${id}"`)).toBe(true)
  })
})
