import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import OpportunitiesTeaser from '@components/Connect/home/OpportunitiesTeaser'

describe('Opportunities near you', () => {
  const html = renderToStaticMarkup(<OpportunitiesTeaser />)

  test('cn15: says it is coming soon and what it will do', () => {
    expect(html).toContain('Opportunities near you')
    expect(html).toContain('Coming soon')
    expect(html).toContain('internships, jobs, events and more from organizations near you')
  })

  test('cn15: nothing in it can be opened, searched or joined', () => {
    expect(/<(a|button|input|select|textarea)\b/.test(html)).toBe(false)
    expect(/\b(href|tabindex|onclick)=/i.test(html)).toBe(false)
    // The sample cards are a picture only: hidden from screen readers and from the pointer.
    expect(html).toContain('<ul aria-hidden="true" class="pointer-events-none')
  })
})
