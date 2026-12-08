import { notFound, redirect } from 'next/navigation'
import { getServerSession } from '@/lib/auth/server'
import { goalActivityApi, type GoalStepActivity } from '@services/goals/activity'
import { getCoachThread } from '@services/coach/activityThread'
import GoalActivityPlayer from '@components/Goals/learner/GoalActivityPlayer'
import CoachActivityThread from '@components/CoachActivity/thread/CoachActivityThread'

export default async function GoalStepActivityPage({ params }: { params: Promise<{ orgslug: string; planslug: string; stepuuid: string }> }) {
  const { orgslug, planslug, stepuuid } = await params
  const session = await getServerSession()
  const token = session?.tokens?.access_token
  if (!token) notFound()
  const goalUuid = decodeURIComponent(planslug)
  const stepUuid = decodeURIComponent(stepuuid)
  let data: GoalStepActivity
  try {
    data = await goalActivityApi.get(goalUuid, stepUuid, token)
  } catch {
    notFound()
  }
  // Welcome is played outside any plan, right after sign-up (GS-1); its step only points there.
  if ((data.activity as any)?.settings?.welcome) {
    redirect(`/orgs/${encodeURIComponent(orgslug)}/first-phase?next=${encodeURIComponent(`/orgs/${orgslug}/plans/${encodeURIComponent(goalUuid)}`)}`)
  }
  // A coach activity is one chat with Coach (CO-8), not pages.
  if ((data.activity as any)?.settings?.coach_script) {
    const thread = await getCoachThread(data.goal.goal_uuid, data.step.step_uuid, token).catch(() => null)
    if (!thread) notFound()
    return <CoachActivityThread orgslug={orgslug} initial={thread} />
  }
  return <GoalActivityPlayer orgslug={orgslug} goalUuid={data.goal.goal_uuid} stepUuid={data.step.step_uuid} activity={data.activity} initialRun={data.run} />
}
