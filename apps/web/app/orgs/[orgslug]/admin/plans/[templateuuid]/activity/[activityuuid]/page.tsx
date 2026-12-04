import { notFound } from 'next/navigation'
import LearningActivityEditor from '@components/Learning/editor/LearningActivityEditor'
import CoachActivityBuilder from '@components/CoachActivity/builder/CoachActivityBuilder'
import { getCoachActivityScript } from '@services/coach/activityScript'
import { getServerSession } from '@/lib/auth/server'
import { getOrganizationContextInfo } from '@services/organizations/orgs'
import { templatesApi } from '@services/goals/templates'

/**
 * Edits the activity a goal template's activity step plays: a coach activity's script of beats (CO-6), or any other
 * activity's pages. Edits change the draft; learners get them on publish.
 */
export default async function TemplateActivityEditorPage({ params }: { params: Promise<{ orgslug: string; templateuuid: string; activityuuid: string }> }) {
  const { orgslug, templateuuid, activityuuid } = await params
  const session = await getServerSession()
  const token = session?.tokens?.access_token
  if (!token) notFound()
  let data: Awaited<ReturnType<typeof templatesApi.activity>>
  try {
    const org = await getOrganizationContextInfo(orgslug, { revalidate: 1800, tags: ['organizations'] })
    data = await templatesApi.activity(Number(org.id), decodeURIComponent(templateuuid), activityuuid.startsWith('learning_activity_') ? activityuuid : `learning_activity_${activityuuid}`, token)
  } catch {
    notFound()
  }
  if ((data.activity.settings as Record<string, unknown> | undefined)?.coach_script) {
    let draft: Awaited<ReturnType<typeof getCoachActivityScript>>
    try {
      draft = await getCoachActivityScript(Number(data.template.org_id), data.activity.activity_uuid, token)
    } catch {
      notFound()
    }
    return <CoachActivityBuilder initial={draft} />
  }
  return <LearningActivityEditor ownerName={data.template.title} orgId={Number(data.template.org_id)} activity={data.activity} />
}
