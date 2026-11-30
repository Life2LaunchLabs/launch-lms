import { ConnectOrgPage } from '@components/Connect/home/ConnectPages'

export default async function ConnectOrganizationPage({ params }: { params: Promise<{ orgslug: string; orguuid: string }> }) {
  const { orgslug, orguuid } = await params
  return <ConnectOrgPage orgslug={orgslug} orgUuid={decodeURIComponent(orguuid)} />
}
