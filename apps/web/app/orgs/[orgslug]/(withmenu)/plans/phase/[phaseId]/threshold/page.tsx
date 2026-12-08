import { Suspense } from 'react'
import ThresholdPage from '@components/Plans/threshold/ThresholdPage'

type Props = { params: Promise<{ orgslug: string; phaseId: string }> }

/** The threshold out of one of the learner's phases (PL-13). */
export default async function PlanPhaseThresholdPage({ params }: Props) {
  const { orgslug, phaseId } = await params
  return <Suspense><ThresholdPage orgslug={orgslug} phaseId={decodeURIComponent(phaseId)} /></Suspense>
}
