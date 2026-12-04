import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import HubHeader, { lookingAt } from '@components/Hub/conversation/HubHeader'
import HubReplyError from '@components/Hub/conversation/HubReplyError'
import { advisorErrorMessage } from '@components/Hub/conversation/advisorError'

const noop = () => {}
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const header = (props: Partial<React.ComponentProps<typeof HubHeader>> = {}) => renderToStaticMarkup(
  <HubHeader conversationUuid="conversation_1" title="Summer job" conversations={[]} loading={false} disabled={false}
    onHistoryOpen={noop} onNew={noop} onSelect={noop} onOpenResources={noop} onRename={async () => {}} onArchive={async () => {}}
    onTuck={noop} onEnd={noop} {...props} />,
)

describe('CO-4 Coach answers', () => {
  test('CH-30 the tray names Coach once at its top', () => {
    const html = header()
    expect(text(html).includes('Coach')).toBe(true)
    expect(html).toContain('aria-label="Your chats with Coach. This one: Summer job"')
  })

  test('CH-31 the tray says what Coach is looking at: the most specific part of the page title', () => {
    expect(lookingAt('Goals | Land a summer job')).toBe('Land a summer job')
    expect(lookingAt('Discover')).toBe('Discover')
    expect(lookingAt('Coach')).toBe('')
    expect(lookingAt(undefined)).toBe('')
  })

  test('CH-33 while Coach works on an answer the tray says it is thinking', () => {
    expect(text(header({ face: 'thinking' }))).toContain('Thinking…')
    expect(text(header({ face: 'idle' }))).not.toContain('Thinking…')
  })

  test('CH-36 when Coach cannot answer it says so and offers to try again; other errors offer no retry', () => {
    const failed = advisorErrorMessage({})
    expect(failed).toBe('Coach couldn’t answer that just now.')
    expect(text(renderToStaticMarkup(<HubReplyError message={failed} onRetry={noop} />))).toBe(`${failed} Try again`)
    expect(text(renderToStaticMarkup(<HubReplyError message="This conversation could not be renamed." onRetry={noop} />))).toBe('This conversation could not be renamed.')
  })
})
