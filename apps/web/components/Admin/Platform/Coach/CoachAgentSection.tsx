'use client'

import type { CoachPolicy } from '@services/coach/admin'
import CoachAbilities from './CoachAbilities'
import CoachFaceSets from './CoachFaceSets'
import CoachKnowledge from './CoachKnowledge'
import CoachModel from './CoachModel'
import { StatusPill } from './CoachShell'

const TITLES: Record<string, string> = { model: 'Model', playbooks: 'Playbooks', face: 'Face', tools: 'Tools' }

/** One section of an agent (CO-9 R5). Every change here stays an unsaved change on this agent until Save as version. */
export default function CoachAgentSection({ section, policy }: { section: string; policy: CoachPolicy }) {
  const changes = policy.release.draft_changes.length
  return (
    <div className="space-y-4">
      <div>
        <h1 className="flex flex-wrap items-center gap-2 text-2xl font-black text-gray-950">{policy.agent.name} · {TITLES[section] || 'Section'}<StatusPill status={policy.agent.status} /></h1>
        <p className="mt-1 text-sm text-gray-600">
          {changes ? `${changes === 1 ? '1 unsaved change' : `${changes} unsaved changes`} on this agent. Save a version on the agent page.` : 'No unsaved changes.'}
          {policy.agent.live ? ' This is the live agent: learners get its current version, not unsaved changes.' : ''}
        </p>
      </div>
      {section === 'model' ? <CoachModel policy={policy} />
        : section === 'playbooks' ? <CoachKnowledge policy={policy} />
          : section === 'face' ? <CoachFaceSets />
            : section === 'tools' ? <CoachAbilities policy={policy} />
              : <p role="alert" className="text-sm text-gray-600">There is no such section.</p>}
    </div>
  )
}
