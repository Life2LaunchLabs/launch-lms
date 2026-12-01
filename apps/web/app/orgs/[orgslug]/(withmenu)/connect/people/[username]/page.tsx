import { ConnectPersonPage } from '@components/Connect/home/ConnectPages'

export default async function ConnectPersonRoute({ params }: { params: Promise<{ orgslug: string; username: string }> }) {
  const { orgslug, username } = await params
  return <ConnectPersonPage orgslug={orgslug} username={decodeURIComponent(username)} />
}
