'use client'

import { useParams } from 'next/navigation'
import { CoachAgentShell, useCoachHref } from '@components/Admin/Platform/Coach/CoachShell'
import CoachAgentSection from '@components/Admin/Platform/Coach/CoachAgentSection'
import { routePaths } from '@services/config/config'

export default function CoachAgentSectionRoute() {
  const { agent, section } = useParams<{ agent: string; section: string }>()
  const href = useCoachHref()
  return (
    <CoachAgentShell agent={agent} back={{ label: 'Agent', href: href(routePaths.owner.platform.coachAgent(agent)) }}>
      {(policy) => <CoachAgentSection section={section} policy={policy} />}
    </CoachAgentShell>
  )
}
