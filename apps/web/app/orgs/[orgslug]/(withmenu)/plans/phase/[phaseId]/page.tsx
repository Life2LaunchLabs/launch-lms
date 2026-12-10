import { Suspense } from 'react'
import PhasePage from '@components/Goals/phases/PhasePage'

type Props = { params: Promise<{ orgslug: string; phaseId: string }> }

/** One phase of the learner's plan: what to do today, its resources and its planning tools (DEV-353). */
export default async function PlanPhasePage({ params }: Props) {
  const { orgslug, phaseId } = await params
  return <Suspense><PhasePage orgslug={orgslug} phaseId={decodeURIComponent(phaseId)} /></Suspense>
}
