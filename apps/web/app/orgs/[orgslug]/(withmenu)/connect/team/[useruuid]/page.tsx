import { MemberAccessPage } from '@components/Connect/team/YourTeam'

export default async function TeamMemberRoute({ params }: { params: Promise<{ orgslug: string; useruuid: string }> }) {
  const { orgslug, useruuid } = await params
  return <MemberAccessPage orgslug={orgslug} userUuid={decodeURIComponent(useruuid)} />
}
