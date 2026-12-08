import { Suspense } from 'react'
import ThresholdPage from '@components/Plans/threshold/ThresholdPage'

type Props = { params: Promise<{ orgslug: string; userUuid: string; phaseId: string }> }

/** Someone's threshold, read-only, when they share their phases with you (TR-18). */
export default async function SharedThresholdPage({ params }: Props) {
  const { orgslug, userUuid, phaseId } = await params
  return <Suspense><ThresholdPage orgslug={orgslug} phaseId={decodeURIComponent(phaseId)} of={decodeURIComponent(userUuid)} /></Suspense>
}
