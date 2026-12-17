'use client'

import { useParams } from 'next/navigation'
import { CoachAgentShell, useCoachHref } from '@components/Admin/Platform/Coach/CoachShell'
import CoachAgentPage from '@components/Admin/Platform/Coach/CoachAgentPage'
import { routePaths } from '@services/config/config'

export default function CoachAgentRoute() {
  const { agent } = useParams<{ agent: string }>()
  const href = useCoachHref()
  return (
    <CoachAgentShell agent={agent} back={{ label: 'Agents', href: href(routePaths.owner.platform.coach()) }}>
      {() => <CoachAgentPage agentUuid={agent} />}
    </CoachAgentShell>
  )
}
