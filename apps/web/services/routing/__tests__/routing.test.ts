import test from 'node:test'
import assert from 'node:assert/strict'
import { discoverFromLegacy, coachFromLegacy, routePaths, withQuery } from '../paths.ts'
import { resolveRequestRouting, type RequestInstanceInfo } from '../requestPolicy.ts'
import { classifyRoute } from '../routeAccess.ts'
import { buildPublicRequestUrl, getCanonicalOrgHostname } from '../context.ts'
import { hubTimestampDate } from '../../hub/timestamp.ts'
import { isManagedHost, legacyParentCookieDomain, safeHandoffPath } from '../handoff.ts'
import { hasRoutableSession, SERVER_AUTH_HEADERS } from '../../auth/sessionCookies.ts'
import { NextRequest } from 'next/server.js'
import { rewriteWithRequestHeaders } from '../rewriteResponse.ts'
import { signedInLanding } from '../signedInLanding.ts'
import { acceptedInvitePath, invitationSiteSlug } from '../inviteSite.ts'

function unsignedToken(exp: number): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
  return `${encode({ alg: 'none' })}.${encode({ exp })}.unsigned`
}

test('routing ignores expired access-only cookies but preserves recoverable sessions', () => {
  const now = 2_000_000_000
  assert.equal(hasRoutableSession({}, now), false)
  assert.equal(hasRoutableSession({ accessToken: 'not-a-jwt' }, now), false)
  assert.equal(hasRoutableSession({ accessToken: unsignedToken(now - 1) }, now), false)
  assert.equal(hasRoutableSession({ accessToken: unsignedToken(now + 1) }, now), true)
  assert.equal(hasRoutableSession({ accessToken: unsignedToken(now - 1), refreshToken: 'not-a-jwt' }, now), false)
  assert.equal(hasRoutableSession({ accessToken: unsignedToken(now - 1), refreshToken: unsignedToken(now - 1) }, now), false)
  assert.equal(hasRoutableSession({ accessToken: unsignedToken(now - 1), refreshToken: unsignedToken(now + 1) }, now), true)
})

test('organization rewrites carry a sanitized server auth context', () => {
  const cookie = 'access_token_cookie=access.jwt; refresh_token_cookie=refresh.jwt'
  const request = new NextRequest('https://unstable.life2launch.app/portfolio', {
    headers: {
      cookie,
      [SERVER_AUTH_HEADERS.accessToken]: 'client-forged-access',
      [SERVER_AUTH_HEADERS.refreshToken]: 'client-forged-refresh',
    },
  })
  const response = rewriteWithRequestHeaders(request, '/orgs/default/portfolio')

  assert.match(response.headers.get('x-middleware-override-headers') || '', /(^|,)cookie(,|$)/)
  assert.equal(response.headers.get('x-middleware-request-cookie'), cookie)
  assert.equal(response.headers.get(`x-middleware-request-${SERVER_AUTH_HEADERS.accessToken}`), 'access.jwt')
  assert.equal(response.headers.get(`x-middleware-request-${SERVER_AUTH_HEADERS.refreshToken}`), 'refresh.jwt')
  assert.equal(response.headers.get('cookie'), null)

  const unauthenticatedRequest = new NextRequest('https://unstable.life2launch.app/portfolio', {
    headers: { [SERVER_AUTH_HEADERS.accessToken]: 'client-forged-access' },
  })
  const unauthenticatedResponse = rewriteWithRequestHeaders(
    unauthenticatedRequest,
    '/orgs/default/portfolio'
  )
  assert.equal(
    unauthenticatedResponse.headers.get(`x-middleware-request-${SERVER_AUTH_HEADERS.accessToken}`),
    null
  )
})

test('session handoff only targets the same installation and one organization label', () => {
  const domain = 'unstable.life2launch.app'
  assert.equal(isManagedHost(domain, domain), true)
  assert.equal(isManagedHost(`school.${domain}`, domain), true)
  for (const host of [
    'school.life2launch.app', 'life2launch.dev',
    `nested.school.${domain}`, `school.${domain}.evil.test`,
    `school.${domain}:9999`, `${domain}@evil.test`,
  ]) {
    assert.equal(isManagedHost(host, domain), false, host)
  }
})

test('handoff return paths cannot navigate to another origin', () => {
  assert.equal(safeHandoffPath('/admin?tab=users#roles'), true)
  for (const path of ['//evil.test', '/\\evil.test', 'https://evil.test', '/home\nX-Test: bad']) {
    assert.equal(safeHandoffPath(path), false, path)
  }
})

test('legacy cookie cleanup only accepts an actual parent of the environment domain', () => {
  assert.equal(legacyParentCookieDomain('unstable.life2launch.app', 'life2launch.app'), '.life2launch.app')
  assert.equal(legacyParentCookieDomain('life2launch.app', '.life2launch.app'), '.life2launch.app')
  assert.equal(legacyParentCookieDomain('unstable.life2launch.app', 'evil.test'), undefined)
  assert.equal(legacyParentCookieDomain('evil-life2launch.app', 'life2launch.app'), undefined)
})

const instanceInfo: RequestInstanceInfo = {
  multi_org_enabled: true,
  default_org_slug: 'default',
  frontend_domain: 'launchlms.test',
  top_domain: 'launchlms.test',
}

test('default organization canonical host is the installation apex regardless of cookie scope', () => {
  assert.equal(
    getCanonicalOrgHostname('default', 'default', 'unstable.life2launch.app'),
    'unstable.life2launch.app'
  )
  assert.equal(
    getCanonicalOrgHostname('school', 'default', 'unstable.life2launch.app'),
    'school.unstable.life2launch.app'
  )
  assert.equal(
    getCanonicalOrgHostname('default', 'default', 'localhost:3000'),
    'localhost'
  )
})

test('Coach treats timezone-less server timestamps as UTC before local display', () => {
  assert.equal(
    hubTimestampDate('2026-09-08T12:00:00').getTime(),
    new Date('2026-09-08T12:00:00Z').getTime()
  )
  assert.equal(
    hubTimestampDate('2026-09-08T12:00:00-07:00').getTime(),
    new Date('2026-09-08T12:00:00-07:00').getTime()
  )
})

test('withQuery omits empty values and encodes query params', () => {
  assert.equal(
    withQuery('/signup', {
      mode: 'create-org',
      next: '/admin/badges',
      inviteCode: '',
      ignored: undefined,
    }),
    '/signup?mode=create-org&next=%2Fadmin%2Fbadges'
  )
})

test('legacy resource and search links land in Discover with their query', () => {
  assert.equal(
    discoverFromLegacy({ channel: 'shared channel', q: 'career planning', tag: ['one', 'two'] }),
    '/discover?q=career+planning&type=resources&channel=shared+channel'
  )
  assert.equal(discoverFromLegacy({ q: 'career planning', type: 'resources' }), '/discover?q=career+planning&type=resources')
  assert.equal(discoverFromLegacy({ query: ['interviews', 'other'] }), '/discover?q=interviews')
  assert.equal(discoverFromLegacy({}), '/discover')
})

test('legacy Coach links open Coach beside Plans, or the resource or search they named', () => {
  assert.equal(coachFromLegacy({}), '/plans?coach=open')
  assert.equal(coachFromLegacy({ conversation: 'hub_conversation_1' }), '/plans?coach=open&coach_conversation=hub_conversation_1')
  assert.equal(coachFromLegacy({ resource: 'resource_abc' }), '/discover?r=abc')
  assert.equal(coachFromLegacy({ q: 'resume help' }), '/discover?q=resume+help')
  assert.equal(coachFromLegacy({ view: 'resources' }), '/discover?type=resources')
})

test('route manifest builds admin tab and owner routes', () => {
  const admin = routePaths.org.admin
  assert.equal(admin.root(), '/admin')
  assert.equal(admin.assignments(), '/admin/plans/assignments')
  assert.equal(admin.planReview({ assignment: 'assignment_1', objective: 'objective_1' }), '/admin/plans/review?assignment=assignment_1&step_key=objective_1')
  assert.equal(admin.livePlan('plan_1'), '/admin/plans/live/plan_1')
  assert.equal(admin.planAssignment('assignment_1'), '/admin/plans/assignments/assignment_1')
  assert.equal(admin.planAssignment('assignment_1', 'learners'), '/admin/plans/assignments/assignment_1/learners')
  assert.equal(admin.livePlan('plan_1', 'reviews'), '/admin/plans/live/plan_1/reviews')
  assert.equal(admin.people.root(), '/admin/threads')
  assert.equal(admin.threads.person(4, 'goal_1'), '/admin/threads/people/4?plan=goal_1')
  assert.equal(admin.threads.group(2), '/admin/threads/groups/2')
  assert.equal(admin.people.user('learner'), '/admin/threads/profiles/people/learner')
  assert.equal(admin.people.user('learner', 'portfolio'), '/admin/threads/profiles/people/learner?tab=portfolio')
  assert.equal(admin.people.group(2), '/admin/threads/profiles/groups/2')
  assert.equal(admin.people.group(2, 'plans', 'assignment_1'), '/admin/threads/profiles/groups/2?view=plans&assignment=assignment_1')
  assert.equal(admin.people.group(2, 'requirements', 'assignment_1'), '/admin/threads/profiles/groups/2?view=requirements')
  assert.equal(admin.people.org('invites'), '/admin/threads/profiles/org?tab=invites')
  assert.equal(admin.learnerFeed('plan_1'), '/admin/plans/live/plan_1?chat=plan')
  assert.equal(admin.template('template 1'), '/admin/plans/template%201')
  assert.equal(admin.insights(), '/admin/insights')
  assert.equal(admin.insightsEvidence(), '/admin/insights/evidence')
  assert.equal(admin.insightsEvidence(3), '/admin/insights/evidence?group=3')
  assert.equal(admin.requirementFramework('framework 1', 'levels'), '/admin/plans/requirements/framework%201/levels')
  assert.equal(admin.requirementFrameworkPlans('fw_1'), '/admin/plans/requirements/fw_1/details')
  assert.equal(admin.requirementFrameworkPlans('fw_1', 'plans'), '/admin/plans/requirements/fw_1/plans')
  assert.equal(admin.plans(), '/admin/plans')
  assert.deepEqual((['plans', 'discover', 'assignments', 'requirements'] as const).map((tab) => admin.plans(tab)), ['/admin/plans', '/admin/plans/discover', '/admin/plans/assignments', '/admin/plans/requirements'])
  assert.equal(admin.requirements(), '/admin/plans/requirements')
  assert.equal(admin.discover(), '/admin/plans/discover')
  assert.equal(admin.discover('money'), '/admin/plans/discover?q=money')
  assert.equal(admin.discoverPlan('goal_template_1'), '/admin/plans/discover/plan/goal_template_1')
  assert.equal(admin.discoverCollection('c 1'), '/admin/plans/discover/collection/c%201')
  assert.equal(admin.organization.discover(), '/admin/org/settings/discover')
  assert.equal(admin.insights('dashboard_1'), '/admin/insights?d=dashboard_1')
  assert.equal(admin.insightsScope('plan', 'tpl_1'), '/admin/insights/plan/tpl_1')
  assert.equal(admin.insightsScope('group', null, 'dashboard_2'), '/admin/insights/group?d=dashboard_2')
  assert.equal(admin.insightsScope('group', '3'), '/admin/insights/group/3')
  assert.equal(admin.resources.channel('channel_1'), '/admin/resources/channel/channel_1')
  assert.equal(admin.resources.item('resource_1'), '/admin/resources/item/resource_1')
  assert.equal(admin.organization.general(), '/admin/org/settings/general')
  assert.equal(admin.payments.overview(), '/admin/payments/overview')
  assert.equal(routePaths.owner.platform.organization(42), '/admin/platform/orgs/42')
  assert.equal(routePaths.owner.platform.newsPost('article_1'), '/admin/news/article_1')
  assert.equal(routePaths.auth.login({ next: '/' }), '/login?next=%2F')
})

test('dead dashboard builders are gone with the dash namespace', () => {
  assert.equal('dash' in routePaths.org, false)
  for (const name of ['analytics', 'feedback', 'boards', 'communities', 'communitySettings', 'programs', 'badge']) {
    assert.equal(name in routePaths.org.admin, false, name)
  }
  for (const name of ['roles', 'userPage', 'groupPlans']) assert.equal(name in routePaths.org.admin.people, false, name)
})

test('route manifest builds auth, account, and public org paths used by navigation surfaces', () => {
  assert.equal(routePaths.auth.signup({ mode: 'create-org' }), '/signup?mode=create-org')
  assert.equal(routePaths.owner.account.root(), '/account')
  assert.equal(routePaths.owner.account.security(), '/account')
  assert.equal(routePaths.owner.account.messages(), '/account/messages')
  assert.equal(routePaths.owner.account.organizations(), '/account/organizations')
  assert.equal(routePaths.owner.account.memory(), '/account/memory')
  assert.equal(routePaths.owner.account.badges(), '/account/badges')
  assert.equal(routePaths.org.home(), '/plans')
  assert.equal(routePaths.org.coachOpen({ prompt: 'Help me plan' }), '/plans?coach=open&coach_prompt=Help+me+plan')
  assert.equal(routePaths.org.portfolio(), '/portfolio')
  assert.equal(routePaths.org.portfolioEdit(), '/portfolio/edit')
  assert.equal(routePaths.org.portfolioResume(), '/portfolio/resume')
  assert.equal(routePaths.org.portfolioTimeline(), '/portfolio/timeline')
  assert.equal(routePaths.org.organization('acme'), '/organization/acme')
  assert.equal(routePaths.org.user('jane'), '/user/jane')
  assert.equal(routePaths.org.userResume('jane'), '/user/jane/resume')
  assert.equal(routePaths.org.userTimeline('jane'), '/user/jane/timeline')
  assert.equal(routePaths.org.search('ai prompts'), '/discover?q=ai+prompts')
  assert.equal(routePaths.org.resource('resource_1'), '/discover?r=1')

  assert.equal(routePaths.org.portfolioBadges(), '/portfolio/badges')
  assert.equal(routePaths.org.discover(), '/discover')
  assert.equal(routePaths.org.badgeAward('K7M2Q9XB'), '/b/K7M2Q9XB')
  assert.equal(routePaths.org.discoverPlan('goal_template_1'), '/discover/plans/goal_template_1')
  assert.equal(routePaths.org.discoverCollection('c 1'), '/discover/collections/c%201')
  assert.equal('badgeDetail' in routePaths.org, false)
  assert.equal('profile' in routePaths.org, false)
  assert.equal('welcome' in routePaths.org, false)
})

test('navigation manifest smoke test keeps representative routes absolute and unique', () => {
  const navigationRoutes = [
    routePaths.org.home(),
    routePaths.org.portfolio(),
    routePaths.org.discover(),
    routePaths.owner.account.root(),
    routePaths.owner.account.messages(),
    routePaths.org.root(),
    routePaths.org.portfolioTimeline(),
    routePaths.org.admin.root(),
    routePaths.org.admin.discover(),
    routePaths.org.admin.people.root(),
    routePaths.org.admin.organization.general(),
    routePaths.owner.platform.organizations(),
  ]

  navigationRoutes.forEach((route) => {
    assert.ok(route.startsWith('/'))
  })

  assert.equal(new Set(navigationRoutes).size, navigationRoutes.length)
})

test('legacy course and collection route helpers are absent', () => {
  assert.equal('course' in routePaths.org, false)
  assert.equal('courses' in routePaths.org, false)
  assert.equal('collections' in routePaths.org, false)
  assert.equal('courseSettings' in routePaths.org.admin, false)
})

test('request policy redirects authenticated org root to plans', () => {
  const decision = resolveRequestRouting({
    requestUrl: 'https://acme.launchlms.test/',
    pathname: '/',
    search: '',
    host: 'acme.launchlms.test',
    hasSession: true,
    instanceInfo,
    resolvedCustomDomainOrgSlug: null,
    orgSubdomainAccess: null,
  })

  assert.equal(decision.action, 'redirect')
  assert.equal(decision.destination, 'https://acme.launchlms.test/plans')
})

test('activity previews render on the requested host so they can be framed', () => {
  for (const [host, hasSession] of [['launchlms.test', false], ['acme.launchlms.test', true]] as const) {
    const decision = resolveRequestRouting({
      requestUrl: `https://${host}/preview/activity/lpv_abc?org=acme&embed=1`,
      pathname: '/preview/activity/lpv_abc',
      search: '?org=acme&embed=1',
      host,
      hasSession,
      instanceInfo,
      resolvedCustomDomainOrgSlug: null,
      orgSubdomainAccess: { user_site_enabled: false },
    })
    assert.equal(decision.action, 'rewrite')
    assert.equal(decision.destination, '/orgs/acme/preview/activity/lpv_abc?org=acme&embed=1')
  }
  const unsafe = resolveRequestRouting({
    requestUrl: 'https://launchlms.test/preview/activity/lpv_abc?org=../x',
    pathname: '/preview/activity/lpv_abc',
    search: '?org=../x',
    host: 'launchlms.test',
    hasSession: false,
    instanceInfo,
    resolvedCustomDomainOrgSlug: null,
    orgSubdomainAccess: null,
  })
  assert.notEqual(unsafe.destination, '/orgs/../x/preview/activity/lpv_abc?org=../x')
})

test('request policy rewrites nested account tabs to the current organization', () => {
  for (const pathname of ['/account/messages', '/account/organizations', '/account/memory', '/account/preferences']) {
    const decision = resolveRequestRouting({
      requestUrl: `https://launchlms.test${pathname}`,
      pathname,
      search: '',
      host: 'launchlms.test',
      hasSession: true,
      instanceInfo,
      resolvedCustomDomainOrgSlug: null,
      orgSubdomainAccess: null,
    })
    assert.equal(decision.action, 'rewrite')
    assert.equal(decision.destination, `/orgs/default${pathname}`)
  }
})

test('request policy keeps review queue links on the canonical org route', () => {
  const target = routePaths.org.admin.planReview({ assignment: 'assignment_1', objective: 'objective_1' })
  const [pathname, query = ''] = target.split('?')
  const decision = resolveRequestRouting({
    requestUrl: `https://launchlms.test${pathname}`,
    pathname,
    search: query ? `?${query}` : '',
    host: 'launchlms.test',
    hasSession: true,
    instanceInfo,
    resolvedCustomDomainOrgSlug: null,
    orgSubdomainAccess: null,
  })
  assert.equal(decision.action, 'rewrite')
  assert.equal(decision.destination, '/orgs/default/admin/plans/review?assignment=assignment_1&step_key=objective_1')
})

test('old admin and dashboard URLs redirect once, in one place, keeping their query', () => {
  const cases: [string, string, string][] = [
    ['/dash', '', '/admin'],
    ['/dash/users/settings/roles', '', '/admin/threads'],
    ['/dash/badges', '?tab=marketplace', '/admin/plans?tab=marketplace'],
    ['/badges/award_1/verify', '', '/badges/award_1'],
    ['/admin/analytics', '', '/admin'],
    ['/admin/boards/board_1/general', '', '/admin'],
    ['/admin/feedback', '', '/admin/platform/feedback'],
    ['/admin/org-management', '', '/admin/platform/orgs'],
    ['/admin/org-management/7', '', '/admin/platform/orgs/7'],
    ['/admin/programs', '', '/admin/plans'],
    ['/admin/programs/program_1/assignments', '', '/admin/plans/program_1'],
    ['/admin/programs/program_1/settings', '', '/admin/plans/program_1'],
    ['/admin/plans/reporting', '', '/admin/insights'],
    ['/admin/insights/frameworks', '', '/admin/plans/requirements'],
    ['/admin/insights/frameworks/fw_1/spec', '', '/admin/plans/requirements/fw_1/spec'],
    ['/admin/insights/frameworks/fw_1', '', '/admin/plans/requirements/fw_1/details'],
    ['/admin/users/groups/3/requirements', '', '/admin/insights/evidence?group=3'],
    ['/admin/users/groups/3/reports', '', '/admin/insights/evidence?group=3'],
    ['/admin/plans/template_1/assignments/new', '', '/admin/plans/template_1'],
    ['/admin/plans/template_1/settings', '', '/admin/plans/template_1'],
    ['/admin/plans/template_1/publish', '', '/admin/plans/template_1'],
    ['/admin/plans/templates', '', '/admin/plans'],
    ['/admin/plans/marketplace', '?type=badges', '/admin/plans/discover?type=badges'],
    ['/admin/plans/marketplace/plan/goal_template_1', '', '/admin/plans/discover/plan/goal_template_1'],
    ['/admin/plans/marketplace/collection/c1', '', '/admin/plans/discover/collection/c1'],
    ['/admin/badges', '', '/admin/plans'],
    ['/admin/badges/discover', '', '/admin/plans'],
    ['/admin/plans/requirements/fw_1', '', '/admin/plans/requirements/fw_1/details'],
    ['/admin/users/jane', '', '/admin/threads/profiles/people/jane'],
    ['/admin/users/roles', '', '/admin/threads'],
    ['/admin/users/user/jane/overview', '', '/admin/threads/profiles/people/jane'],
    ['/admin/users/user/jane/messages', '', '/admin/threads/profiles/people/jane'],
    ['/admin/users/cohorts/3/programs/assignment_1', '', '/admin/threads/profiles/groups/3?view=plans&assignment=assignment_1'],
    ['/admin/users/cohorts/3', '', '/admin/threads/profiles/groups/3'],
    ['/admin/users/groups/3/plans', '?assignment=assignment_1', '/admin/threads/profiles/groups/3?view=plans&assignment=assignment_1'],
    ['/admin/users/groups/3/members', '', '/admin/threads/profiles/groups/3'],
    ['/admin/users/groups/3/programs/assignment_1/learners', '', '/admin/threads/profiles/groups/3?view=plans&assignment=assignment_1'],
    ['/admin/badges/marketplace', '', '/admin/plans/discover'],
    ['/admin/badges/badge/abc', '', '/admin/plans'],
    ['/admin/badges/badge/abc/routes', '', '/admin/plans'],
    ['/admin/plans/badge/abc/routes', '', '/admin/plans'],
    ['/admin/badges/collection/c1/badges', '', '/admin/plans'],
    ['/admin/resources/channel_1', '', '/admin/resources/channel/channel_1'],
    ['/admin/resources/channel_1/moderation', '', '/admin/resources/channel/channel_1'],
    ['/admin/resources/tags', '', '/admin/resources'],
    ['/plans/groups/assignment_1', '', '/plans'],
  ]
  for (const [pathname, search, expected] of cases) {
    const decision = resolveRequestRouting({
      requestUrl: `https://acme.launchlms.test${pathname}${search}`,
      pathname,
      search,
      host: 'acme.launchlms.test',
      hasSession: true,
      instanceInfo,
      resolvedCustomDomainOrgSlug: null,
      orgSubdomainAccess: null,
    })
    assert.equal(decision.action, 'redirect', pathname)
    assert.equal(decision.destination, `https://acme.launchlms.test${expected}`, pathname)
  }
})

test('live admin pages are not caught by the legacy redirects', () => {
  for (const pathname of ['/admin', '/admin/plans', '/admin/plans/template_1', '/admin/plans/assignments', '/admin/plans/assignments/a_1/learners', '/admin/plans/live/p_1/overview', '/admin/insights', '/admin/insights/evidence', '/admin/plans/requirements', '/admin/plans/requirements/fw_1/spec', '/admin/plans/discover', '/admin/plans/discover/plan/goal_template_1', '/admin/resources', '/admin/resources/library', '/admin/resources/channel/channel_1', '/admin/resources/item/resource_1', '/admin/users/groups/3', '/admin/users/user/jane', '/admin/users/chat/chat_1', '/plans/sb3']) {
    const decision = resolveRequestRouting({
      requestUrl: `https://acme.launchlms.test${pathname}`,
      pathname,
      search: '',
      host: 'acme.launchlms.test',
      hasSession: true,
      instanceInfo,
      resolvedCustomDomainOrgSlug: null,
      orgSubdomainAccess: null,
    })
    assert.equal(decision.action, 'rewrite', pathname)
    assert.equal(decision.destination, `/orgs/acme${pathname}`, pathname)
  }
})

test('request policy rewrites unauthenticated org root to the landing page', () => {
  const decision = resolveRequestRouting({
    requestUrl: 'https://acme.launchlms.test/',
    pathname: '/',
    search: '',
    host: 'acme.launchlms.test',
    hasSession: false,
    instanceInfo,
    resolvedCustomDomainOrgSlug: null,
    orgSubdomainAccess: null,
  })

  assert.equal(decision.action, 'rewrite')
  assert.equal(decision.destination, '/orgs/acme/')
})

test('request policy rewrites main-domain traffic into internal org routes', () => {
  const decision = resolveRequestRouting({
    requestUrl: 'https://launchlms.test/badges',
    pathname: '/badges',
    search: '',
    host: 'launchlms.test',
    hasSession: true,
    instanceInfo,
    resolvedCustomDomainOrgSlug: null,
    orgSubdomainAccess: null,
  })

  assert.equal(decision.action, 'rewrite')
  assert.equal(decision.destination, '/orgs/default/badges')
})

test('request policy preserves query params when rewriting user profile routes', () => {
  const decision = resolveRequestRouting({
    requestUrl: 'https://launchlms.test/user/admin?tab=achievements',
    pathname: '/user/admin',
    search: '?tab=achievements',
    host: 'launchlms.test',
    hasSession: true,
    instanceInfo,
    resolvedCustomDomainOrgSlug: null,
    orgSubdomainAccess: null,
  })

  assert.equal(decision.action, 'rewrite')
  assert.equal(decision.destination, '/orgs/default/user/admin?tab=achievements')
})

test('request policy keeps main-host dashboard traffic on the default org even if old org cookies existed', () => {
  const decision = resolveRequestRouting({
    requestUrl: 'https://launchlms.test/admin',
    pathname: '/admin',
    search: '',
    host: 'launchlms.test',
    hasSession: true,
    instanceInfo,
    resolvedCustomDomainOrgSlug: null,
    orgSubdomainAccess: null,
  })

  assert.equal(decision.action, 'rewrite')
  assert.equal(decision.destination, '/orgs/default/admin')
})

test('request policy rewrites custom-domain traffic into resolved org routes and keeps host-scoped cookies', () => {
  const decision = resolveRequestRouting({
    requestUrl: 'https://learn.example.com/badges',
    pathname: '/badges',
    search: '',
    host: 'learn.example.com',
    hasSession: true,
    instanceInfo,
    resolvedCustomDomainOrgSlug: 'acme',
    orgSubdomainAccess: null,
  })

  assert.equal(decision.action, 'rewrite')
  assert.equal(decision.destination, '/orgs/acme/badges')
  assert.ok(decision.cookies?.some((cookie) => cookie.name === 'launchlms_custom_domain'))
})

test('request policy routes auth pages through auth namespace while preserving org cookies', () => {
  const decision = resolveRequestRouting({
    requestUrl: 'https://acme.launchlms.test/login',
    pathname: '/login',
    search: '?next=%2Fdash',
    host: 'acme.launchlms.test',
    hasSession: false,
    instanceInfo,
    resolvedCustomDomainOrgSlug: null,
    orgSubdomainAccess: null,
  })

  assert.equal(decision.action, 'rewrite')
  assert.equal(decision.destination, '/auth/login?next=%2Fdash')
})

test('request policy keeps auth query params when rewriting create-org signup flow', () => {
  const decision = resolveRequestRouting({
    requestUrl: 'https://launchlms.test/signup?mode=create-org',
    pathname: '/signup',
    search: '?mode=create-org',
    host: 'launchlms.test',
    hasSession: false,
    instanceInfo,
    resolvedCustomDomainOrgSlug: null,
    orgSubdomainAccess: null,
  })

  assert.equal(decision.action, 'rewrite')
  assert.equal(decision.destination, '/auth/signup?mode=create-org')
})

test('request policy redirects authenticated login and signup pages to plans', () => {
  const loginDecision = resolveRequestRouting({
    requestUrl: 'https://acme.launchlms.test/login',
    pathname: '/login',
    search: '',
    host: 'acme.launchlms.test',
    hasSession: true,
    instanceInfo,
    resolvedCustomDomainOrgSlug: null,
    orgSubdomainAccess: null,
  })
  const signupDecision = resolveRequestRouting({
    requestUrl: 'https://acme.launchlms.test/signup',
    pathname: '/signup',
    search: '',
    host: 'acme.launchlms.test',
    hasSession: true,
    instanceInfo,
    resolvedCustomDomainOrgSlug: null,
    orgSubdomainAccess: null,
  })

  assert.equal(loginDecision.action, 'redirect')
  assert.equal(loginDecision.destination, 'https://acme.launchlms.test/plans')
  assert.equal(signupDecision.action, 'redirect')
  assert.equal(signupDecision.destination, 'https://acme.launchlms.test/plans')
})

test('request policy preserves an explicit login recovery target despite a stale session hint', () => {
  const decision = resolveRequestRouting({
    requestUrl: 'https://acme.launchlms.test/login?next=%2Fportfolio',
    pathname: '/login',
    search: '?next=%2Fportfolio',
    host: 'acme.launchlms.test',
    hasSession: true,
    instanceInfo,
    resolvedCustomDomainOrgSlug: null,
    orgSubdomainAccess: null,
  })

  assert.equal(decision.action, 'rewrite')
  assert.equal(decision.destination, '/auth/login?next=%2Fportfolio')
})

test('request policy redirects unauthenticated protected paths to root landing', () => {
  const decision = resolveRequestRouting({
    requestUrl: 'https://acme.launchlms.test/resources',
    pathname: '/resources',
    search: '',
    host: 'acme.launchlms.test',
    hasSession: false,
    instanceInfo,
    resolvedCustomDomainOrgSlug: null,
    orgSubdomainAccess: null,
  })

  assert.equal(decision.action, 'redirect')
  assert.equal(decision.destination, 'https://acme.launchlms.test/')
})

test('request policy sends a signed-out invitation link to sign in and back', () => {
  const decision = resolveRequestRouting({
    requestUrl: 'https://acme.launchlms.test/connect/invitation/plan_invitation_1',
    pathname: '/connect/invitation/plan_invitation_1',
    search: '',
    host: 'acme.launchlms.test',
    hasSession: false,
    instanceInfo,
    resolvedCustomDomainOrgSlug: null,
    orgSubdomainAccess: null,
  })

  assert.equal(decision.action, 'redirect')
  assert.equal(decision.destination, 'https://acme.launchlms.test/login?next=%2Fconnect%2Finvitation%2Fplan_invitation_1')
})

test('route access treats welcome onboarding as public', () => {
  assert.equal(classifyRoute('/').kind, 'public')
  assert.equal(classifyRoute('/welcome').kind, 'public')
  assert.equal(classifyRoute('/for-organizations').kind, 'public')
  assert.equal(classifyRoute('/data').kind, 'public')
})

test('request policy serves the Privacy Policy and Terms of Use signed out on any address (DEV-23)', () => {
  for (const pathname of ['/privacy', '/terms']) {
    assert.equal(classifyRoute(pathname).kind, 'public')
    for (const host of ['launchlms.test', 'acme.launchlms.test']) {
      const decision = resolveRequestRouting({
        requestUrl: `https://${host}${pathname}`,
        pathname,
        search: '',
        host,
        hasSession: false,
        instanceInfo,
        resolvedCustomDomainOrgSlug: null,
        orgSubdomainAccess: null,
      })
      assert.equal(decision.action, 'next')
    }
  }
})

test('route access exposes badge awards and the plan pages their badges point to', () => {
  assert.equal(classifyRoute('/b/K7M2Q9XB').kind, 'public')
  assert.equal(classifyRoute('/badges/award_1').kind, 'public')
  assert.equal(classifyRoute('/discover/plans/goal_template_1').kind, 'public')
  assert.equal(classifyRoute('/discover/collections/c1').kind, 'public')
  assert.equal(classifyRoute('/discover').kind, 'protected')
})

test('route access opens an organization\'s page signed out (the API decides whether it is listed)', () => {
  assert.equal(classifyRoute('/organization/trail-crew').kind, 'public')
  assert.equal(classifyRoute('/organization').kind, 'protected')
  assert.equal(classifyRoute('/organizations').kind, 'protected')
})

test('route access opens an Insights capture\'s read-only link signed out, and nothing else in Insights', () => {
  assert.equal(classifyRoute('/insights/shared/tok_123').kind, 'public')
  assert.equal(classifyRoute('/insights/shared').kind, 'protected')
  assert.equal(classifyRoute('/admin/insights/captures/cap_1').kind, 'protected')
})

test('route access exposes only the new public portfolio surfaces', () => {
  assert.equal(classifyRoute('/user/maya').kind, 'public')
  assert.equal(classifyRoute('/user/maya/work').kind, 'public')
  assert.equal(classifyRoute('/user/maya/work/community-garden').kind, 'public')
  for (const page of ['/timeline', '/timeline/barista', '/projects', '/projects/robot-arm', '/badges', '/resume', '/achievements']) {
    assert.equal(classifyRoute(`/user/maya${page}`).kind, 'public', page)
  }
  assert.equal(classifyRoute('/user/maya/portfolio/post').kind, 'protected')
})

test('request policy serves welcome onboarding from the app route', () => {
  const decision = resolveRequestRouting({
    requestUrl: 'https://acme.launchlms.test/welcome?email=learner%40example.com',
    pathname: '/welcome',
    search: '?email=learner%40example.com',
    host: 'acme.launchlms.test',
    hasSession: false,
    instanceInfo,
    resolvedCustomDomainOrgSlug: null,
    orgSubdomainAccess: null,
  })

  assert.equal(decision.action, 'next')
})

test('request policy serves the student data page signed out on any address (DEV-25)', () => {
  for (const host of ['launchlms.test', 'acme.launchlms.test']) {
    const decision = resolveRequestRouting({
      requestUrl: `https://${host}/data`,
      pathname: '/data',
      search: '',
      host,
      hasSession: false,
      instanceInfo,
      resolvedCustomDomainOrgSlug: null,
      orgSubdomainAccess: null,
    })
    assert.equal(decision.action, 'next')
  }
})

test('request policy allows unauthenticated badge entry pages', () => {
  const canonicalDecision = resolveRequestRouting({
    requestUrl: 'https://acme.launchlms.test/badges/badge-slug',
    pathname: '/badges/badge-slug',
    search: '',
    host: 'acme.launchlms.test',
    hasSession: false,
    instanceInfo,
    resolvedCustomDomainOrgSlug: null,
    orgSubdomainAccess: null,
  })
  assert.equal(canonicalDecision.action, 'rewrite')
  assert.equal(canonicalDecision.destination, '/orgs/acme/badges/badge-slug')
})

test('request policy serves an Insights read-only link to a visitor who is signed out', () => {
  const decision = resolveRequestRouting({
    requestUrl: 'https://acme.launchlms.test/insights/shared/tok_123',
    pathname: '/insights/shared/tok_123',
    search: '',
    host: 'acme.launchlms.test',
    hasSession: false,
    instanceInfo,
    resolvedCustomDomainOrgSlug: null,
    orgSubdomainAccess: null,
  })
  assert.equal(decision.action, 'rewrite')
  assert.equal(decision.destination, '/orgs/acme/insights/shared/tok_123')
})

test('request policy redirects direct internal org paths to canonical org URLs', () => {
  const subdomainDecision = resolveRequestRouting({
    requestUrl: 'https://launchlms.test/orgs/acme/resources',
    pathname: '/orgs/acme/resources',
    search: '',
    host: 'launchlms.test',
    hasSession: true,
    instanceInfo,
    resolvedCustomDomainOrgSlug: null,
    orgSubdomainAccess: null,
  })
  const defaultDecision = resolveRequestRouting({
    requestUrl: 'https://acme.launchlms.test/orgs/default/resources?tab=all',
    pathname: '/orgs/default/resources',
    search: '?tab=all',
    host: 'acme.launchlms.test',
    hasSession: true,
    instanceInfo,
    resolvedCustomDomainOrgSlug: null,
    orgSubdomainAccess: null,
  })

  assert.equal(subdomainDecision.action, 'redirect')
  assert.equal(subdomainDecision.destination, 'https://acme.launchlms.test/resources')
  assert.equal(defaultDecision.action, 'redirect')
  assert.equal(defaultDecision.destination, 'https://launchlms.test/resources?tab=all')
})

test('canonical redirects do not expose a reverse proxy internal scheme or port', () => {
  const publicRequestUrl = buildPublicRequestUrl(
    'http://life2launch-core.com:8000/orgs/default/badges/teamwork',
    'life2launch-core.com',
    'https'
  )
  const decision = resolveRequestRouting({
    requestUrl: publicRequestUrl,
    pathname: '/orgs/default/badges/teamwork',
    search: '?returnTo=%2Fportfolio',
    host: 'life2launch-core.com',
    hasSession: true,
    instanceInfo: {
      ...instanceInfo,
      frontend_domain: 'life2launch-core.com',
      top_domain: 'life2launch-core.com',
    },
    resolvedCustomDomainOrgSlug: null,
    orgSubdomainAccess: null,
  })

  assert.equal(decision.action, 'redirect')
  assert.equal(
    decision.destination,
    'https://life2launch-core.com/badges/teamwork?returnTo=%2Fportfolio'
  )
})

test('request policy rewrites sitemap and annotates org slug header', () => {
  const decision = resolveRequestRouting({
    requestUrl: 'https://acme.launchlms.test/sitemap.xml',
    pathname: '/sitemap.xml',
    search: '',
    host: 'acme.launchlms.test',
    hasSession: true,
    instanceInfo,
    resolvedCustomDomainOrgSlug: null,
    orgSubdomainAccess: null,
  })

  assert.equal(decision.action, 'rewrite')
  assert.equal(decision.destination, '/api/sitemap')
  assert.equal(decision.headers?.['X-Sitemap-Orgslug'], 'acme')
})

test('request policy brands main-host auth routes with the default org', () => {
  const decision = resolveRequestRouting({
    requestUrl: 'https://launchlms.test/login',
    pathname: '/login',
    search: '',
    host: 'launchlms.test',
    hasSession: false,
    instanceInfo,
    resolvedCustomDomainOrgSlug: null,
    orgSubdomainAccess: null,
  })

  assert.equal(decision.action, 'rewrite')
  assert.equal(decision.destination, '/auth/login')
  assert.equal(decision.cookies?.length ?? 0, 0)
})

test('request policy redirects non-entitled org subdomains back to the main host', () => {
  const decision = resolveRequestRouting({
    requestUrl: 'https://acme.launchlms.test/badges',
    pathname: '/badges',
    search: '',
    host: 'acme.launchlms.test',
    hasSession: true,
    instanceInfo,
    resolvedCustomDomainOrgSlug: null,
    orgSubdomainAccess: { user_site_enabled: false },
  })

  assert.equal(decision.action, 'redirect')
  assert.equal(decision.destination, 'https://launchlms.test/badges')
})

test('the staff welcome stays on an org subdomain without a learner site, like its admin', () => {
  const decision = resolveRequestRouting({
    requestUrl: 'https://acme.launchlms.test/joined?tour=1',
    pathname: '/joined',
    search: '?tour=1',
    host: 'acme.launchlms.test',
    hasSession: true,
    instanceInfo,
    resolvedCustomDomainOrgSlug: null,
    orgSubdomainAccess: { user_site_enabled: false },
  })
  assert.notEqual(decision.action, 'redirect')
  assert.match(String(decision.destination), /^\/orgs\/acme\/joined/)
})

test('signing in on an org address without a learner site stays there (FEED-53)', () => {
  const decision = resolveRequestRouting({
    requestUrl: 'https://acme.launchlms.test/redirect_from_auth',
    pathname: '/redirect_from_auth',
    search: '',
    host: 'acme.launchlms.test',
    hasSession: true,
    instanceInfo,
    resolvedCustomDomainOrgSlug: null,
    orgSubdomainAccess: { user_site_enabled: false },
  })
  assert.equal(decision.action, 'rewrite')
  assert.equal(decision.destination, '/auth/redirect')
})

test('after signing in on an org address, its staff land on its admin', () => {
  const base = { staffOrgSlugs: ['acme', 'other'], preference: {}, ownerOrgSlug: 'main' }
  assert.deepEqual(signedInLanding({ ...base, hostOrgSlug: 'acme' }), { orgslug: 'acme', side: 'admin' })
  // A learner of that org keeps the learner side.
  assert.deepEqual(signedInLanding({ ...base, staffOrgSlugs: [], hostOrgSlug: 'acme' }), { orgslug: 'main', side: 'learner' })
  // On the main site with nothing remembered, staff reach their school's admin (DEV-42, FEED-199)...
  assert.deepEqual(signedInLanding({ ...base, hostOrgSlug: null }), { orgslug: 'acme', side: 'admin' })
  assert.deepEqual(signedInLanding({ ...base, staffOrgSlugs: ['main', 'acme'], hostOrgSlug: null }), { orgslug: 'acme', side: 'admin' })
  // ...unless they last chose the learner side.
  assert.deepEqual(signedInLanding({ ...base, hostOrgSlug: null, preference: { side: 'learner', orgslug: 'main' } }), { orgslug: 'main', side: 'learner' })
  assert.deepEqual(signedInLanding({ ...base, hostOrgSlug: null, preference: { side: 'admin', orgslug: 'other' } }), { orgslug: 'other', side: 'admin' })
  assert.deepEqual(signedInLanding({ ...base, hostOrgSlug: null, preference: { side: 'admin', orgslug: 'gone' } }), { orgslug: 'acme', side: 'admin' })
})

test('an invitation opened on another site moves to its own organization (FEED-83)', () => {
  const invitation = { kind: 'invitation', org: { slug: 'acme' } }
  assert.equal(invitationSiteSlug(invitation, 'main'), 'acme')
  assert.equal(invitationSiteSlug(invitation, 'acme'), null)
  assert.equal(invitationSiteSlug({ kind: 'link', org: { slug: 'acme' } }, 'main'), null)
  assert.equal(invitationSiteSlug(null, 'main'), null)
  assert.equal(invitationSiteSlug(undefined, 'main'), null)
})

test('request policy lets a signed-in visitor open an invitation link instead of sending them home', () => {
  const input = {
    requestUrl: 'https://acme.launchlms.test/signup?invitation=abc',
    pathname: '/signup',
    host: 'acme.launchlms.test',
    hasSession: true,
    instanceInfo,
    resolvedCustomDomainOrgSlug: null,
    orgSubdomainAccess: null,
  }
  assert.equal(resolveRequestRouting({ ...input, search: '?invitation=abc' }).action, 'rewrite')
  assert.equal(resolveRequestRouting({ ...input, search: '?inviteCode=XYZ' }).action, 'rewrite')
  assert.equal(resolveRequestRouting({ ...input, search: '' }).action, 'redirect')
})

test('accepting a staff or admin invitation in the app opens the org welcome; learners stay put (FEED-84/95)', () => {
  assert.equal(acceptedInvitePath('staff'), '/joined')
  assert.equal(acceptedInvitePath('admin'), '/joined')
  assert.equal(acceptedInvitePath(2), '/joined')
  assert.equal(acceptedInvitePath(1), '/joined')
  assert.equal(acceptedInvitePath('learner'), null)
  assert.equal(acceptedInvitePath(4), null)
  assert.equal(acceptedInvitePath(undefined), null)
})

test('a signed-in visitor sent from an org address to the main site keeps their session (DEV-42, FEED-361)', () => {
  const base = {
    search: '?map=1',
    host: 'acme.launchlms.test',
    instanceInfo,
    resolvedCustomDomainOrgSlug: null,
    orgSubdomainAccess: { user_site_enabled: false },
  }
  // Host-only cookies: the session lives on the org address, so the move goes through the handoff.
  const signedIn = resolveRequestRouting({ ...base, requestUrl: 'https://acme.launchlms.test/plans?map=1', pathname: '/plans', hasSession: true, cookieScope: 'host-only' })
  assert.equal(signedIn.action, 'redirect')
  const handoff = new URL(String(signedIn.destination))
  assert.equal(handoff.origin, 'https://launchlms.test')
  assert.equal(handoff.pathname, '/api/auth/handoff/start')
  assert.equal(handoff.searchParams.get('source'), 'acme.launchlms.test')
  assert.equal(handoff.searchParams.get('return'), '/plans?map=1')
  // Signed out, or with cookies shared across addresses, it stays a plain redirect.
  const signedOut = resolveRequestRouting({ ...base, requestUrl: 'https://acme.launchlms.test/plans?map=1', pathname: '/plans', hasSession: false, cookieScope: 'host-only' })
  assert.equal(signedOut.destination, 'https://launchlms.test/plans?map=1')
  const shared = resolveRequestRouting({ ...base, requestUrl: 'https://acme.launchlms.test/plans?map=1', pathname: '/plans', hasSession: true, cookieScope: 'shared-domain' })
  assert.equal(shared.destination, 'https://launchlms.test/plans?map=1')
})

test('a student signed in from Canvas stays on the org address inside the Canvas page (FEED-653)', () => {
  const base = {
    search: '',
    host: 'acme.launchlms.test',
    instanceInfo,
    resolvedCustomDomainOrgSlug: null,
    orgSubdomainAccess: { user_site_enabled: false },
    cookieScope: 'host-only',
    requestUrl: 'https://acme.launchlms.test/plans',
    pathname: '/plans',
  }
  // The Canvas session's cookies are partitioned to this host, so no hop to the main site and no handoff.
  const canvas = resolveRequestRouting({ ...base, hasSession: true, canvasSession: true })
  assert.equal(canvas.action, 'rewrite')
  assert.equal(canvas.destination, '/orgs/acme/plans')
  const home = resolveRequestRouting({ ...base, requestUrl: 'https://acme.launchlms.test/', pathname: '/', hasSession: true, canvasSession: true })
  assert.equal(home.destination, 'https://acme.launchlms.test/plans')
  // The same student in a normal tab still moves to the main site.
  const tab = resolveRequestRouting({ ...base, hasSession: true, canvasSession: false })
  assert.equal(new URL(String(tab.destination)).pathname, '/api/auth/handoff/start')
})

test('request policy serves the design system catalog from its root route, not an org page (DEV-345)', () => {
  const decision = resolveRequestRouting({
    requestUrl: 'https://launchlms.test/design-system',
    pathname: '/design-system',
    search: '',
    host: 'launchlms.test',
    hasSession: true,
    instanceInfo,
    resolvedCustomDomainOrgSlug: null,
    orgSubdomainAccess: null,
  })
  assert.equal(decision.action, 'next')
})
