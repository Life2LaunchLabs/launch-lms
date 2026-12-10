import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import HubHeader from '@components/Hub/conversation/HubHeader'
import { HubContext, type HubContextValue } from '@components/Hub/HubContext'

const noop = () => {}

// DEV-355: on a computer the side panel offers Full screen instead of an X; full screen's X goes back to the panel.
function header(hub: Partial<HubContextValue> | null, conversationUuid: string | null = 'chat-1') {
  const node = <HubHeader conversationUuid={conversationUuid} conversationStarted title="Summer job" conversations={[]} loading={false} disabled={false}
    onHistoryOpen={noop} onNew={noop} onSelect={noop} onOpenResources={noop} onRename={async () => {}} onArchive={async () => {}}
    onTuck={noop} onEnd={noop} />
  return renderToStaticMarkup(hub ? <HubContext.Provider value={hub as HubContextValue}>{node}</HubContext.Provider> : node)
}

describe('Coach full screen', () => {
  test('the desktop side panel header shows hide and Full screen, and no X', () => {
    const html = header({ fullScreen: false, setFullScreen: noop })
    expect(html).toContain('Show the page')
    expect(html).toContain('aria-label="Full screen"')
    expect(html).not.toContain('End conversation')
    expect(html).not.toContain('Close Coach')
    expect(html).not.toContain('Back to the side panel')
  })

  test('full screen has an X that goes back to the side panel and does not end the conversation', () => {
    const html = header({ fullScreen: true, setFullScreen: noop })
    expect(html).toContain('Back to the side panel')
    expect(html).not.toContain('End conversation')
    expect(html).not.toContain('aria-label="Full screen"')
  })

  test('ending a conversation stays in the options menu', () => {
    // The ⋯ trigger is there in both modes; its items (New chat, Rename, Archive, Coach memories) open from it.
    expect(header({ fullScreen: false, setFullScreen: noop })).toContain('Conversation options')
    expect(header({ fullScreen: true, setFullScreen: noop })).toContain('Conversation options')
  })

  test('on a phone (no full screen offered) the header is unchanged: hide and the X that ends the conversation', () => {
    const html = header({ fullScreen: false })
    expect(html).toContain('Show the page')
    expect(html).toContain('End conversation')
    expect(html).not.toContain('Full screen')
  })
})
