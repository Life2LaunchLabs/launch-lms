import { YourTeamPage } from '@components/Connect/team/YourTeam'

export default async function YourTeamRoute({ params }: { params: Promise<{ orgslug: string }> }) {
  const { orgslug } = await params
  return <YourTeamPage orgslug={orgslug} />
}
