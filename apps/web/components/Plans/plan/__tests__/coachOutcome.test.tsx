import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { CoachOutcome } from '@components/Plans/plan/InlineStep'
import { stepTags } from '@components/Plans/plan/stepStaff'

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

describe('CH-16 a coach activity step can name a portfolio outcome', () => {
  test('the builder offers a project or an experience besides What I’m like', () => {
    const html = renderToStaticMarkup(<CoachOutcome config={{ activity_uuid: 'a', coach: true, outcome: { kind: 'project' } }} onChange={() => {}} />)
    expect(text(html)).toContain('When it’s done')
    expect(text(html)).toContain('Also add to the portfolio as a project')
    expect(text(html)).toContain('Also add to the portfolio as an experience')
    expect(html).toContain('value="project" selected')
  })

  test('its row in the plan is marked Portfolio, like a plain step that names one', () => {
    const tags = stepTags({ key: 'a', type: 'activity', title: 'What are you into?', config: { activity_uuid: 'a', coach: true, outcome: { kind: 'experience' } } } as never)
    expect(tags.map((tag) => tag.label)).toContain('Portfolio')
  })
})

describe('CH-16 the builder saves a coach activity step’s outcome', () => {
  const previous = { key: 's', type: 'activity', title: 'What are you into?', config: { activity_uuid: 'learning_activity_a', coach: true }, materials: [], requirement_node_uuids: [] } as never

  test('choosing one keeps the activity and adds the outcome', async () => {
    const { stepFrom } = await import('@components/Plans/plan/PlanSteps')
    const open = { key: 's', isNew: false, activityUuid: 'learning_activity_a', links: [], draft: { type: 'activity', title: 'What are you into?', description: '', config: { activity_uuid: '', coach: true, outcome: { kind: 'project' } }, completed_by: 'learner', review_required: false, reviewer_guidance: '', after: [], due_week: null } } as never
    expect(stepFrom(open, previous).config).toEqual({ activity_uuid: 'learning_activity_a', coach: true, outcome: { kind: 'project' } })
  })

  test('choosing What I’m like only takes the outcome off again', async () => {
    const { stepFrom } = await import('@components/Plans/plan/PlanSteps')
    const before = { ...(previous as object), config: { activity_uuid: 'learning_activity_a', coach: true, outcome: { kind: 'project' } } } as never
    const open = { key: 's', isNew: false, activityUuid: 'learning_activity_a', links: [], draft: { type: 'activity', title: 'What are you into?', description: '', config: { activity_uuid: 'learning_activity_a', coach: true, outcome: null }, completed_by: 'learner', review_required: false, reviewer_guidance: '', after: [], due_week: null } } as never
    expect(stepFrom(open, before).config).toEqual({ activity_uuid: 'learning_activity_a', coach: true })
  })
})
