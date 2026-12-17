import { redirect } from 'next/navigation'
import { routePaths } from '@services/routing/paths'

// CO-9: these settings live on each agent's page now; the Agents tab lists the agents.
export default function CoachOldTabPage() {
  redirect(routePaths.owner.platform.coach())
}
