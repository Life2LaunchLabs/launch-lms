import { getConfig } from '@services/config/config'

export const COACH_SANDBOX_API = 'demo/sandbox/coach'
export const SANDBOX_TAG_PREFIX = 'sandbox:'

function protocol(): string {
  return getConfig('NEXT_PUBLIC_LAUNCHLMS_HTTPS', 'true') === 'true' ? 'https' : 'http'
}

/** The demo host serves on the same port as the main site (none in production). */
function port(): string {
  return typeof window !== 'undefined' && window.location.port ? `:${window.location.port}` : ''
}

function demoOrigin(): string {
  return `${protocol()}://${getConfig('NEXT_PUBLIC_LAUNCHLMS_DEMO_HOST', 'demo.life2launch.app')}${port()}`
}

function sandboxPath(agent: string, learner?: string): string {
  const query = new URLSearchParams({ agent, ...(learner ? { learner } : {}) })
  return `/demo/sandbox?${query.toString()}`
}

/**
 * With host-only cookies (unstable and production) nothing the main site sets reaches the demo host, so
 * the sandbox's sign-in moves between them through the one-use session handoff (/api/auth/handoff).
 */
export function hostOnlyCookies(): boolean {
  return getConfig('NEXT_PUBLIC_LAUNCHLMS_COOKIE_SCOPE', 'shared-domain') === 'host-only'
}

/** The session handoff: `origin` takes the sign-in from `source`, then opens `path`. */
export function handoffLink(origin: string, source: string, path: string): string {
  const query = new URLSearchParams({ source, return: path })
  return `${origin}/api/auth/handoff/start?${query.toString()}`
}

/** The main site's host (with port), where a platform admin is signed in. */
export function mainHost(): string {
  return getConfig('NEXT_PUBLIC_LAUNCHLMS_DOMAIN', 'life2launch.app')
}

/** Try in sandbox (CO-10 R1): the sandbox opens on the demo host, on this agent. */
export function sandboxLink(agent: string, learner?: string): string {
  return `${demoOrigin()}${sandboxPath(agent, learner)}`
}

/**
 * Where Try in sandbox goes (R1). With host-only cookies the demo host first takes the admin's sign-in
 * from this site, then starts the sandbox on its server (app/api/demo/sandbox/begin); the admin stays
 * signed in here.
 */
export function trySandboxLink(agent: string, fromHost: string): string {
  return handoffLink(demoOrigin(), fromHost, `/api/demo/sandbox/begin?${new URLSearchParams({ agent }).toString()}`)
}

export function isSandboxTag(tag: string | null | undefined): boolean {
  return Boolean(tag && tag.startsWith(SANDBOX_TAG_PREFIX))
}

/**
 * Done (R11) goes back to the agent page on the main site, not the demo host. The main site's sign-in is
 * never touched by the sandbox (Try in sandbox takes a copy through the handoff and the demo host drops it
 * once the sandbox starts), so it goes straight there. Going back through the handoff instead sent the
 * admin to the Login form: the demo host no longer holds their sign-in to hand back (UT-88).
 */
export function agentPageOnMainSite(orgSlug: string, agent: string): string {
  const domain = getConfig('NEXT_PUBLIC_LAUNCHLMS_DOMAIN', 'life2launch.app')
  return `${protocol()}://${domain}/orgs/${encodeURIComponent(orgSlug)}/admin/platform/coach/agents/${encodeURIComponent(agent)}`
}

/** DEV-381: the sandbox opens with Coach ready (beside the app on desktop, full screen on a phone). */
export function withCoachOpen(path: string): string {
  return `${path}${path.includes('?') ? '&' : '?'}coach=open`
}
