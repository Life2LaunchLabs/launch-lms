import { afterEach, describe, expect, test } from 'bun:test'
import { agentPageOnMainSite, sandboxLink, trySandboxLink } from '@services/coach/sandboxPaths'

// CO-10 (DEV-373) R1 and R11 on host-only cookies (unstable and production, UT-87): the sign-in moves
// between the main site and the demo host through the one-use session handoff, never a shared cookie.

function configure(scope: 'host-only' | 'shared-domain') {
  ;(globalThis as any).window = {
    location: { port: '' },
    __RUNTIME_CONFIG__: {
      NEXT_PUBLIC_LAUNCHLMS_COOKIE_SCOPE: scope,
      NEXT_PUBLIC_LAUNCHLMS_DOMAIN: 'unstable.life2launch.app',
      NEXT_PUBLIC_LAUNCHLMS_DEMO_HOST: 'demo.unstable.life2launch.app',
      NEXT_PUBLIC_LAUNCHLMS_HTTPS: 'true',
    },
  }
}

afterEach(() => { delete (globalThis as any).window })

describe('CO10 R1 Try in sandbox opens the sandbox on the demo host', () => {
  test('with host-only cookies the demo host takes the admin sign-in from the main site, then starts the sandbox on its server', () => {
    configure('host-only')
    const link = new URL(trySandboxLink('coach_agent_1', 'unstable.life2launch.app'))
    expect(link.origin).toBe('https://demo.unstable.life2launch.app')
    expect(link.pathname).toBe('/api/auth/handoff/start')
    expect(link.searchParams.get('source')).toBe('unstable.life2launch.app')
    expect(link.searchParams.get('return')).toBe('/api/demo/sandbox/begin?agent=coach_agent_1')
  })

  test('the sandbox link itself stays on the demo host', () => {
    configure('shared-domain')
    expect(sandboxLink('coach_agent_1', 'salah')).toBe('https://demo.unstable.life2launch.app/demo/sandbox?agent=coach_agent_1&learner=salah')
  })
})

describe('CO10 R11 Finish lands the admin on the agent page, signed in', () => {
  test('with host-only cookies the main site takes the sign-in back from the demo host on the way', () => {
    configure('host-only')
    const link = new URL(agentPageOnMainSite('default', 'coach_agent_1', 'demo.unstable.life2launch.app'))
    expect(link.origin).toBe('https://unstable.life2launch.app')
    expect(link.pathname).toBe('/api/auth/handoff/start')
    expect(link.searchParams.get('source')).toBe('demo.unstable.life2launch.app')
    expect(link.searchParams.get('return')).toBe('/orgs/default/admin/platform/coach/agents/coach_agent_1')
  })

  test('with a shared cookie domain it goes straight to the agent page', () => {
    configure('shared-domain')
    expect(agentPageOnMainSite('default', 'coach_agent_1', 'demo.unstable.life2launch.app'))
      .toBe('https://unstable.life2launch.app/orgs/default/admin/platform/coach/agents/coach_agent_1')
  })
})
