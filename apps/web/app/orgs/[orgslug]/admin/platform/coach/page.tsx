'use client'

import React from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@components/ui/button'
import CoachShell from '@components/Admin/Platform/Coach/CoachShell'
import CoachAgents, { NewAgentDialog } from '@components/Admin/Platform/Coach/CoachAgents'
import type { CoachAgentCard } from '@services/coach/admin'

export default function CoachAgentsPage() {
  const [creating, setCreating] = React.useState<{ copyFrom?: CoachAgentCard } | null>(null)
  return (
    <>
      <CoachShell active="agents" actions={<Button type="button" onClick={() => setCreating({})}><Plus size={15} />New agent</Button>}>
        {() => <CoachAgents onNew={(copyFrom) => setCreating({ copyFrom })} />}
      </CoachShell>
      <NewAgentDialog open={creating !== null} copyFrom={creating?.copyFrom} onClose={() => setCreating(null)} />
    </>
  )
}
