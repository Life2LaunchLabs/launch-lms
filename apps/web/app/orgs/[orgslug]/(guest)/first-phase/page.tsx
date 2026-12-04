import { Metadata } from 'next'
import { Suspense } from 'react'
import PageLoading from '@components/Objects/Loaders/PageLoading'
import CoachOnboarding from '@components/Onboarding/Coach/CoachOnboarding'

export const metadata: Metadata = {
  title: 'Getting started',
  robots: { index: false, follow: false },
}

/** A new learner starts here: a full-screen conversation with Coach, before the rest of the app (GS-1, CH-01). */
export default function FirstPhasePage() {
  return <Suspense fallback={<PageLoading />}><CoachOnboarding /></Suspense>
}
