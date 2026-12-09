import { redirect } from 'next/navigation'
import { getServerAccessToken } from '@/lib/auth/server'
import { BuiltinActivityRoute } from '@components/Pages/Portfolio/v2/BuiltinActivityPlayer'

// Taking the interests from the portfolio: the same activity a plan's step plays (C-7).
export default async function TakeInterestsPage({ params }: { params: Promise<{ orgslug: string }> }) {
  const { orgslug } = await params
  if (!(await getServerAccessToken())) redirect('/')
  return <BuiltinActivityRoute orgslug={orgslug} kind="interest_quiz" />
}
