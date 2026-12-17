import { NextRequest, NextResponse } from 'next/server'
import { buildPublicRequestUrl } from '@services/routing/context'
import { getConfig } from '@services/config/config'
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from '@services/auth/cookies'

export const runtime = 'nodejs'

const BACKEND = (process.env.LAUNCHLMS_INTERNAL_BACKEND_URL || getConfig('NEXT_PUBLIC_LAUNCHLMS_BACKEND_URL') || 'http://localhost:1338').replace(/\/+$/, '')
const AGENT = /^[A-Za-z0-9_-]{1,120}$/

/**
 * Try in sandbox with host-only cookies (CO-10 R1, UT-87). The session handoff brings the platform admin's
 * sign-in to the demo host and lands here. The sandbox starts on the server at once, before the page
 * loads: a real sign-in can't refresh on the demo host, so the page would sign it out before a start
 * from the browser could use it. The ticket stays on the demo host and the admin's sign-in there is
 * dropped; the main site's sign-in is never touched.
 */
export async function GET(request: NextRequest) {
  const publicUrl = new URL(buildPublicRequestUrl(request.url, request.headers.get('x-forwarded-host') || request.headers.get('host'), request.headers.get('x-forwarded-proto')))
  const agent = request.nextUrl.searchParams.get('agent') || ''
  const entry = new URL('/demo/sandbox', publicUrl)
  if (AGENT.test(agent)) entry.searchParams.set('agent', agent)
  const token = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value
  if (!AGENT.test(agent) || !token) {
    entry.searchParams.set('error', 'Open the sandbox from an agent in Platform › Coach.')
    return NextResponse.redirect(entry, 303)
  }
  const options = { httpOnly: true, secure: publicUrl.protocol === 'https:', sameSite: 'lax' as const, path: '/' }
  let detail = 'The demo service is unavailable. Please try again shortly.'
  try {
    const upstream = await fetch(`${BACKEND}/api/v1/demo/sandbox/start`, {
      method: 'POST', cache: 'no-store',
      headers: {
        'Content-Type': 'application/json', Authorization: `Bearer ${token}`,
        Cookie: `demo_pending_cookie=${request.cookies.get('demo_pending_cookie')?.value || ''}`,
        'X-Forwarded-Host': request.headers.get('host') || publicUrl.host,
        'X-Forwarded-For': request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown',
      },
      body: JSON.stringify({ agent, learner: '' }),
      signal: AbortSignal.timeout(120000),
    })
    const data = await upstream.json().catch(() => ({}))
    if (upstream.ok && typeof data.pending_token === 'string') {
      entry.searchParams.set('started', '1')
      const response = NextResponse.redirect(entry, 303)
      response.cookies.set('demo_pending_cookie', data.pending_token, { ...options, maxAge: 900 })
      for (const name of [ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE, 'launchlms_has_session']) response.cookies.set(name, '', { ...options, maxAge: 0 })
      response.headers.set('Cache-Control', 'no-store')
      return response
    }
    if (typeof data.detail === 'string') detail = data.detail
  } catch {
    // Falls through to the message above.
  }
  entry.searchParams.set('error', detail.slice(0, 300))
  const response = NextResponse.redirect(entry, 303)
  for (const name of [ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE, 'launchlms_has_session']) response.cookies.set(name, '', { ...options, maxAge: 0 })
  return response
}
