import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import HubHeader from '@components/Hub/conversation/HubHeader'
import type { HubConversationSummary } from '@services/hub/advisor'

const conversation = (n: number) => ({
  conversation_uuid: `conversation_${n}`,
  title: `Chat ${n}`,
  updated_at: '2026-11-01T12:00:00Z',
  resource_count: 0,
}) as HubConversationSummary

const many = Array.from({ length: 8 }, (_, i) => conversation(i + 1))
const noop = () => {}

const header = (props: Partial<React.ComponentProps<typeof HubHeader>>) => renderToStaticMarkup(
  <HubHeader conversationUuid={null} title="Coach" conversations={many} loading={false} disabled={false}
    onHistoryOpen={noop} onNew={noop} onSelect={noop} onOpenResources={noop}
    onRename={async () => {}} onArchive={async () => {}} onTuck={noop} onEnd={noop} {...props} />,
)

describe('Coach home history', () => {
  test('the header on Coach home has no conversation switcher', () => {
    const html = header({})
    expect(html).toContain('Coach')
    expect(html).not.toContain('lucide-chevron-down')
  })

  test('inside a chat the header title still opens the conversation switcher', () => {
    const html = header({ conversationUuid: 'conversation_1', title: 'Chat 1' })
    expect(html).toContain('Chat 1')
    expect(html).toContain('lucide-chevron-down')
  })
})
