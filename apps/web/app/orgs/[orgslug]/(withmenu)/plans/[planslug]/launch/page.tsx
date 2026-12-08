import { notFound } from 'next/navigation'
import { getServerSession } from '@/lib/auth/server'
import { goalSetupApi, type GoalSetupView } from '@services/goals/launch'
import GoalSetupThread from '@components/Goals/learner/GoalSetupThread'

/** Setting up a new goal: its own coach activity, outside any plan (Henry, 2026-12-08). */
export default async function GoalLaunchPage({ params }: { params: Promise<{ orgslug: string; planslug: string }> }) {
  const { orgslug, planslug } = await params
  const session = await getServerSession()
  const token = session?.tokens?.access_token
  if (!token) notFound()
  let view: GoalSetupView
  try {
    view = await goalSetupApi.get(decodeURIComponent(planslug), token)
  } catch {
    notFound()
  }
  return <GoalSetupThread orgslug={orgslug} initial={view} />
}
