import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { SWRConfig } from 'swr'
import HubHomeStack from '@components/Hub/home/HubHomeStack'
import { getAPIUrl } from '@services/config/config'
import { HUB_NEXT_ACTIONS_PATH } from '@services/hub/nextActions'

const actions = [
  { kind: 'step', goal_uuid: 'goal_1', step_uuid: 'step_1', title: 'Extended Application: collection of evidence for the graduation requirement', reason: 'Next in your goal', route: '/plans' },
]

// DEV-385: on a phone the "What to do next" cards ran past the Coach panel because the list's
// implicit auto column grew to fit the nowrap title. The list keeps one bounded column instead.
describe('Coach "What to do next" cards fit the panel', () => {
  const html = renderToStaticMarkup(
    <SWRConfig value={{ provider: () => new Map([[`${getAPIUrl()}${HUB_NEXT_ACTIONS_PATH}`, { data: actions, isLoading: false, isValidating: false }]]) }}>
      <HubHomeStack orgslug="demo" token="t" disabled={false} onPick={() => {}} />
    </SWRConfig>,
  )

  test('the list has one column bounded to the panel width', () => {
    expect(html).toContain('<ul class="grid grid-cols-1 gap-3">')
  })

  test('each card can shrink and its long title truncates', () => {
    expect(html).toContain('<li class="min-w-0">')
    expect(/class="min-w-0 flex-1"><span class="block truncate[^"]*">Extended Application/.test(html)).toBe(true)
  })
})
