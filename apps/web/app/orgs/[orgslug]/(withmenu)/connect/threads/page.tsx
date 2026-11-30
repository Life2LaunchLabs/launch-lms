import AllThreads from '@components/Connect/home/AllThreads'

export default async function AllThreadsPage({ params }: { params: Promise<{ orgslug: string }> }) {
  const { orgslug } = await params
  return <AllThreads orgslug={orgslug} />
}
