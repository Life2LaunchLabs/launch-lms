import { getConfig } from '@services/config/config'

export const COACH_SANDBOX_API = 'demo/sandbox/coach'
export const SANDBOX_TAG_PREFIX = 'sandbox:'

/** Try in sandbox (CO-10 R1): the sandbox opens on the demo host, on this agent. */
export function sandboxLink(agent: string, learner?: string): string {
  const host = getConfig('NEXT_PUBLIC_LAUNCHLMS_DEMO_HOST', 'demo.life2launch.app')
  const protocol = getConfig('NEXT_PUBLIC_LAUNCHLMS_HTTPS', 'true') === 'true' ? 'https' : 'http'
  // The demo host serves on the same port as the main site (none in production).
  const port = typeof window !== 'undefined' && window.location.port ? `:${window.location.port}` : ''
  const query = new URLSearchParams({ agent, ...(learner ? { learner } : {}) })
  return `${protocol}://${host}${port}/demo/sandbox?${query.toString()}`
}

export function isSandboxTag(tag: string | null | undefined): boolean {
  return Boolean(tag && tag.startsWith(SANDBOX_TAG_PREFIX))
}

/** Done (R11) goes back to the agent page on the main site, not the demo host. */
export function agentPageOnMainSite(orgSlug: string, agent: string): string {
  const protocol = getConfig('NEXT_PUBLIC_LAUNCHLMS_HTTPS', 'true') === 'true' ? 'https' : 'http'
  const domain = getConfig('NEXT_PUBLIC_LAUNCHLMS_DOMAIN', 'life2launch.app')
  return `${protocol}://${domain}/orgs/${encodeURIComponent(orgSlug)}/admin/platform/coach/agents/${encodeURIComponent(agent)}`
}
