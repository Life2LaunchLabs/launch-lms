import { ROUTING_COOKIES } from './cookies.ts'
import {
  buildOrgSubdomainUrl,
  buildMainDomainUrl,
  resolveOrgHostContext,
} from './context.ts'
import {
  classifyRoute,
  isAuthenticatedAuthRedirectPath,
} from './routeAccess.ts'
import { legacyRedirectPath } from './legacyRedirects.ts'

export interface RequestInstanceInfo {
  multi_org_enabled: boolean
  default_org_slug: string
  frontend_domain: string
  top_domain: string
}

export interface RequestRoutingCookie {
  name: string
  value: string
  path: string
  domain?: string
}

export interface RoutingDecision {
  action: 'next' | 'rewrite' | 'redirect'
  destination?: string
  cookies?: RequestRoutingCookie[]
  headers?: Record<string, string>
}

export interface ResolveRequestRoutingInput {
  requestUrl: string
  pathname: string
  search: string
  host: string | null
  hasSession: boolean
  instanceInfo: RequestInstanceInfo
  resolvedCustomDomainOrgSlug?: string | null
  orgSubdomainAccess?: { user_site_enabled: boolean } | null
  /** 'host-only' when sign-in cookies stay on the address that set them (unstable, production). */
  cookieScope?: string
  /** A session signed in from a Canvas course: it lives on the org's own address, inside the Canvas page. */
  canvasSession?: boolean
}

function getAdminMigrationPath(pathname: string): string {
  if (pathname === '/login') return '/login'
  if (pathname === '/' || pathname === '') return '/admin/platform'
  if (pathname === '/organizations') return '/admin/platform/orgs'
  if (pathname.startsWith('/organizations/')) {
    const orgId = pathname.split('/')[2]
    return `/admin/platform/orgs/${orgId}`
  }
  if (pathname === '/users') return '/admin/platform/users'
  if (pathname === '/analytics') return '/admin/platform'
  return '/admin/platform'
}

function getHomeRedirectDestination(requestUrl: string): string {
  return new URL('/plans', requestUrl).toString()
}

function parseInternalOrgPath(pathname: string): { orgSlug: string; externalPath: string } | null {
  const match = pathname.match(/^\/orgs\/([^/]+)(\/.*)?$/)
  if (!match) return null
  return {
    orgSlug: decodeURIComponent(match[1]),
    externalPath: match[2] || '/',
  }
}

function buildCanonicalOrgUrl(
  input: ResolveRequestRoutingInput,
  orgSlug: string,
  externalPath: string,
  hostingMode: 'multi' | 'single'
): string {
  const { instanceInfo, requestUrl, search } = input

  if (
    input.resolvedCustomDomainOrgSlug &&
    input.resolvedCustomDomainOrgSlug === orgSlug
  ) {
    const url = new URL(requestUrl)
    url.pathname = externalPath
    url.search = search
    return url.toString()
  }

  if (hostingMode === 'multi' && orgSlug !== instanceInfo.default_org_slug) {
    return buildOrgSubdomainUrl(
      requestUrl,
      orgSlug,
      externalPath,
      search,
      instanceInfo.frontend_domain
    )
  }

  return buildMainDomainUrl(
    requestUrl,
    externalPath,
    search,
    instanceInfo.frontend_domain
  )
}

export function resolveRequestRouting(
  input: ResolveRequestRoutingInput
): RoutingDecision {
  const { instanceInfo, pathname, search } = input
  const context = resolveOrgHostContext({
    host: input.host,
    frontendDomain: instanceInfo.frontend_domain,
    defaultOrgSlug: instanceInfo.default_org_slug,
    resolvedCustomDomainOrgSlug: input.resolvedCustomDomainOrgSlug,
    subdomainAllowed: input.orgSubdomainAccess?.user_site_enabled ?? true,
  })
  const hostingMode = instanceInfo.multi_org_enabled ? 'multi' : 'single'
  const route = classifyRoute(pathname)

  const isAdminSubdomain =
    context.bareHost.startsWith('admin.') ||
    (context.subdomainOrgSlug === null &&
      context.bareHost !== '' &&
      context.bareHost.endsWith(`.${context.bareFrontendDomain}`) &&
      context.bareHost.slice(0, context.bareHost.length - (`.${context.bareFrontendDomain}`).length) === 'admin')

  if (isAdminSubdomain) {
    return {
      action: 'redirect',
      destination: buildMainDomainUrl(
        input.requestUrl,
        getAdminMigrationPath(pathname),
        search,
        instanceInfo.frontend_domain
      ),
    }
  }

  if (route.kind === 'auth') {
    if (
      input.hasSession &&
      isAuthenticatedAuthRedirectPath(pathname) &&
      // An invitation link still opens for someone signed in: signup shows the join screen.
      !['next', 'invitation', 'inviteCode'].some((param) => new URLSearchParams(search).has(param))
    ) {
      return {
        action: 'redirect',
        destination: getHomeRedirectDestination(input.requestUrl),
      }
    }

    const cookies: RequestRoutingCookie[] = []
    const headers: Record<string, string> = {}

    if (context.hostMode === 'custom' && input.host) {
      cookies.push({
        name: ROUTING_COOKIES.customDomain,
        value: input.host,
        path: '/',
      })
      headers['x-custom-domain'] = input.host
    }

    return {
      action: 'rewrite',
      destination: `/auth${pathname}${search}`,
      cookies,
      headers,
    }
  }

  if (route.kind === 'callback') {
    return {
      action: 'rewrite',
      destination: `${pathname}${search}`,
    }
  }

  // The design system catalog lives at the root (app/design-system), not under an org: it shows only where it's switched on.
  if (pathname === '/welcome' || pathname === '/data' || pathname === '/privacy' || pathname === '/terms' || pathname === '/design-system') {
    return {
      action: 'next',
    }
  }

  if (pathname.startsWith('/payments/stripe/connect/oauth')) {
    const searchParams = new URLSearchParams(search)
    const orgSlug = searchParams.get('state')?.split('_')[0]
    const redirectParams = new URLSearchParams(search)

    if (orgSlug) {
      redirectParams.set('orgslug', orgSlug)
    }

    return {
      action: 'rewrite',
      destination: `/payments/stripe/connect/oauth${redirectParams.toString() ? `?${redirectParams.toString()}` : ''}`,
    }
  }

  if (pathname.startsWith('/health')) {
    return {
      action: 'rewrite',
      destination: '/api/health',
    }
  }

  // Activity previews are framed by other apps (Claude's inline preview), and
  // a frame may only load the origin it was given, so serve them where they
  // are requested instead of redirecting to the org's canonical host.
  const previewOrg = pathname.startsWith('/preview/activity/') ? new URLSearchParams(search).get('org') : null
  if (previewOrg && /^[a-z0-9][a-z0-9-]{0,62}$/i.test(previewOrg)) {
    return {
      action: 'rewrite',
      destination: `/orgs/${previewOrg}${pathname}${search}`,
    }
  }

  if (
    hostingMode === 'multi' &&
    context.subdomainOrgSlug &&
    context.subdomainOrgSlug !== instanceInfo.default_org_slug &&
    !pathname.startsWith('/admin') &&
    // The staff welcome after accepting an invite opens on the org's address, like the admin it leads to.
    pathname !== '/joined' &&
    // So does the step after signing in there: the session lives on this address (host-only cookies),
    // and on the main site it'd be signed out and sent back to the login page.
    pathname !== '/redirect_from_auth' &&
    // A Canvas session stays on the org's address: its cookies are partitioned to that host inside the
    // Canvas page, and a hop to the main site can't carry them over there (FEED-653).
    !input.canvasSession &&
    !context.subdomainAllowed
  ) {
    const destination = buildMainDomainUrl(
      input.requestUrl,
      pathname,
      search,
      instanceInfo.frontend_domain
    )
    // Someone signed in here (a new learner signs up on the school's address) keeps their session on
    // the main site: with host-only cookies it lives on this address only, so carry it over (DEV-42, FEED-361).
    if (input.hasSession && input.cookieScope === 'host-only') {
      const handoff = new URL('/api/auth/handoff/start', destination)
      handoff.search = ''
      handoff.searchParams.set('source', new URL(input.requestUrl).host)
      handoff.searchParams.set('return', `${pathname}${search}`)
      return { action: 'redirect', destination: handoff.toString() }
    }
    return {
      action: 'redirect',
      destination,
    }
  }

  if (route.kind === 'internal') {
    const internalPath = parseInternalOrgPath(pathname)
    if (internalPath) {
      return {
        action: 'redirect',
        destination: buildCanonicalOrgUrl(
          input,
          internalPath.orgSlug,
          internalPath.externalPath,
          hostingMode
        ),
      }
    }

    return {
      action: 'redirect',
      destination: new URL('/', input.requestUrl).toString(),
    }
  }

  if (pathname === '/redirect_from_auth') {
    return {
      action: 'rewrite',
      destination: `/auth/redirect${search}`,
    }
  }

  const legacyTarget = legacyRedirectPath(pathname)
  if (legacyTarget) {
    // The request's own query carries over; the new path's query wins where both name a parameter.
    const destination = new URL(legacyTarget, input.requestUrl)
    new URLSearchParams(search).forEach((value, key) => { if (!destination.searchParams.has(key)) destination.searchParams.set(key, value) })
    return { action: 'redirect', destination: destination.toString() }
  }

  if (pathname.startsWith('/sitemap.xml')) {
    return {
      action: 'rewrite',
      destination: '/api/sitemap',
      headers: {
        'X-Sitemap-Orgslug': context.resolvedOrgSlug,
      },
    }
  }

  if (pathname === '/robots.txt') {
    return {
      action: 'rewrite',
      destination: '/api/robots',
      headers: {
        'X-Robots-Orgslug': context.resolvedOrgSlug,
      },
    }
  }

  if (!input.hasSession && route.kind === 'protected') {
    // An invitation link from an email comes back after signing in, instead of losing itself on the front page.
    if (/^\/connect\/invitation\/[^/]+$/.test(pathname)) {
      const login = new URL('/login', input.requestUrl)
      login.searchParams.set('next', `${pathname}${search}`)
      return { action: 'redirect', destination: login.toString() }
    }
    return {
      action: 'redirect',
      destination: new URL('/', input.requestUrl).toString(),
    }
  }

  const orgSlug =
    hostingMode === 'single'
      ? instanceInfo.default_org_slug
      : context.hostMode === 'subdomain' || context.hostMode === 'custom'
        ? context.resolvedOrgSlug
        : instanceInfo.default_org_slug

  if (pathname === '/') {
    if (input.hasSession) {
      return {
        action: 'redirect',
        destination: getHomeRedirectDestination(input.requestUrl),
      }
    }

    return {
      action: 'rewrite',
      destination: `/orgs/${orgSlug}/${search}`,
    }
  }

  if (context.hostMode === 'custom' && input.resolvedCustomDomainOrgSlug) {
    return {
      action: 'rewrite',
      destination: `/orgs/${input.resolvedCustomDomainOrgSlug}${pathname}${search}`,
      cookies: [
        {
          name: ROUTING_COOKIES.customDomain,
          value: input.host || '',
          path: '/',
        },
      ],
      headers: input.host ? { 'x-custom-domain': input.host } : {},
    }
  }

  return {
    action: 'rewrite',
    destination: `/orgs/${orgSlug}${pathname}${search}`,
  }
}
