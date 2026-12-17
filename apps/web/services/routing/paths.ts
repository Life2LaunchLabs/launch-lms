/** A group profile's tabs (People when none); requirements moved to Insights. */
export type GroupView = 'plans' | 'join' | 'requirements'
/** A person's profile tabs (Overview when none). */
export type PersonTab = 'overview' | 'portfolio' | 'plans' | 'access'
/** The organization's profile tabs (Overview when none). */
export type OrgTab = 'overview' | 'invites' | 'join'

/** The Plans area's tabs, each its own page, always in this order. */
export type PlansTabId = 'plans' | 'discover' | 'assignments' | 'requirements' | 'requests'
/** A requirement framework's pages under Plans › Requirements. */
export type FrameworkSubpage = 'details' | 'levels' | 'spec' | 'plans' | 'edit'

const PLANS_TAB_PATHS: Record<PlansTabId, string> = {
  plans: '/admin/plans',
  discover: '/admin/plans/discover',
  assignments: '/admin/plans/assignments',
  requirements: '/admin/plans/requirements',
  requests: '/admin/plans/requests',
}

function frameworkPage(frameworkUuid: string, subpage: FrameworkSubpage = 'details'): string {
  return `/admin/plans/requirements/${encodeURIComponent(frameworkUuid)}/${encodeURIComponent(subpage)}`
}

/** A framework list for a report: every framework, some, or none. */
export type QueryParamValue =
  | string
  | number
  | boolean
  | null
  | undefined

export function withQuery(
  path: string,
  params?: Record<string, QueryParamValue>
): string {
  if (!params) return path

  const search = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return
    search.set(key, String(value))
  })

  const query = search.toString()
  return query ? `${path}?${query}` : path
}

function flatten(params: Record<string, string | string[] | undefined>, key: string): string | undefined {
  const value = params[key]
  return Array.isArray(value) ? value[0] : value
}

/** Where old Hub/Coach, resources and search URLs land: Discover keeps the query and resource filters. */
export function discoverFromLegacy(params: Record<string, string | string[] | undefined>): string {
  const query = flatten(params, 'q') || flatten(params, 'query')
  const resourceFilter = ['channel', 'user_channel', 'resource_types', 'tags', 'access', 'provider'].some((key) => flatten(params, key))
  const type = flatten(params, 'type') === 'resources' || flatten(params, 'view') === 'resources' || resourceFilter ? 'resources' : undefined
  return withQuery('/discover', { q: query, type, channel: flatten(params, 'channel'), resource_types: flatten(params, 'resource_types') })
}

/**
 * The old full-page Hub/Coach URLs. Coach lives beside every page, so a conversation link opens
 * Coach over Plans; a resource opens its page in Discover; a search becomes a Discover search.
 */
export function coachFromLegacy(params: Record<string, string | string[] | undefined>): string {
  const resource = flatten(params, 'resource')
  if (resource) return routePaths.org.resource(resource)
  if (flatten(params, 'q') || flatten(params, 'query') || flatten(params, 'view') === 'resources' || flatten(params, 'channel')) return discoverFromLegacy(params)
  return routePaths.org.coachOpen({ conversation: flatten(params, 'conversation') })
}

export const routePaths = {
  auth: {
    login: (params?: { next?: string; redirect?: string }) =>
      withQuery('/login', params),
    signup: (params?: { next?: string; inviteCode?: string; invitation?: string; mode?: string }) =>
      withQuery('/signup', params),
    orgSignup: () => '/start',
    forgot: () => '/forgot',
    reset: () => '/reset',
    verifyEmail: () => '/verify-email',
    redirect: () => '/auth/redirect',
    callbackGoogle: () => '/auth/callback/google',
    callbackSSO: () => '/auth/sso/callback',
    tokenExchange: () => '/auth/token-exchange',
  },
  owner: {
    root: () => '/',
    login: (params?: { next?: string; redirect?: string }) =>
      withQuery('/login', params),
    account: {
      root: () => '/account',
      general: () => '/account',
      security: () => '/account',
      messages: () => '/account/messages',
      organizations: () => '/account/organizations',
      memory: () => '/account/memory',
      /** Emails and phone: what the résumé prints (PF-3). */
      contact: () => '/account/contact',
      preferences: () => '/account/preferences',
      badges: () => '/account/badges',
    },
    platform: {
      overview: () => '/admin/platform',
      organizations: () => '/admin/platform/orgs',
      users: () => '/admin/platform/users',
      user: (username: string) => `/admin/platform/users/${encodeURIComponent(username)}`,
      requests: () => '/admin/platform/requests',
      feedback: () => '/admin/platform/feedback',
      demo: () => '/admin/platform/demo',
      userTests: () => '/admin/platform/user-tests',
      userTestCohort: (cohortUuid: string) => `/admin/platform/user-tests/${encodeURIComponent(cohortUuid)}`,
      coach: () => '/admin/platform/coach',
      /** One Coach agent's page (CO-9), or one of its sections: model, playbooks, face or tools. */
      coachAgent: (agentUuid: string, section?: string) => `/admin/platform/coach/agents/${encodeURIComponent(agentUuid)}${section ? `/${section}` : ''}`,
      settings: () => '/admin/platform/settings',
      datasets: () => '/admin/platform/datasets',
      dataset: (kind: string) => `/admin/platform/datasets/${encodeURIComponent(kind)}`,
      /** The old name for Datasets; the page sends people on. */
      estimates: () => '/admin/platform/estimates',
      news: () => '/admin/news',
      newsNewPost: () => '/admin/news/new-post',
      newsPost: (articleUuid: string) => `/admin/news/${articleUuid}`,
      analytics: () => '/admin/platform',
      organization: (orgId: string | number) => `/admin/platform/orgs/${orgId}`,
    },
  },
  org: {
    root: () => '/',
    /** The marketing page for people who run learning for others. */
    forOrganizations: () => '/for-organizations',
    /** Plans is where the learner app opens. */
    home: () => '/plans',
    /** Opens Coach beside Plans, optionally resuming a conversation or starting with a prompt. */
    coachOpen: (params?: { conversation?: string; prompt?: string }) => withQuery('/plans', { coach: 'open', coach_conversation: params?.conversation, coach_prompt: params?.prompt }),
    portfolio: () => '/portfolio',
    /** Your Education Plan and Profile with this organization, if it supports you. */
    /** A learner's Education Plan and Profile, with the school named by its slug (learners use the main site). */
    epp: (school?: string) => withQuery('/epp', { org: school || null }),
    connect: () => '/connect',
    chat: (conversationUuid: string) => `/connect/${encodeURIComponent(conversationUuid)}`,
    /** All threads (CN-12, CN-20). */
    threads: () => '/connect/threads',
    /** An organization the learner works with, from their side (CN-13). */
    connectOrg: (orgUuid: string) => `/connect/org/${encodeURIComponent(orgUuid)}`,
    /** Someone the learner shares threads with (CN-14). */
    connectPerson: (username: string) => `/connect/people/${encodeURIComponent(username)}`,
    /** Your team (TH-3), and what one member can see. */
    team: () => '/connect/team',
    teamMember: (userUuid: string) => `/connect/team/${encodeURIComponent(userUuid)}`,
    /** One invitation to a plan, where its email links: opens the chat it waits in. */
    invitation: (invitationUuid: string) => `/connect/invitation/${encodeURIComponent(invitationUuid)}`,
    portfolioProjects: () => '/portfolio/projects',
    portfolioProjectsNew: () => '/portfolio/projects/new',
    portfolioProjectDetail: (projectUuid: string) => `/portfolio/projects/${encodeURIComponent(projectUuid)}`,
    portfolioPreview: () => '/portfolio/preview',
    portfolioEdit: () => '/portfolio/edit',
    portfolioPost: (slug: string) => `/portfolio/journal/${slug}`,
    portfolioResume: () => '/portfolio/resume',
    portfolioTimeline: () => '/portfolio/timeline',
    /** What I'm like: the learner's results, such as a strengths test. */
    portfolioResults: () => '/portfolio/results',
    portfolioTimelineDetail: (timelineUuid: string) => `/portfolio/timeline/${encodeURIComponent(timelineUuid)}`,
    portfolioBadges: () => '/portfolio/badges',
    /** One badge a learner earned, by its short code: the badge, who earned it, and its certificate. */
    badgeAward: (code: string) => `/b/${encodeURIComponent(code)}`,
    /** A captured dashboard's read-only link: no sign-in, small numbers hidden. */
    insightsShared: (token: string) => `/insights/shared/${encodeURIComponent(token)}`,
    organizations: () => '/organizations',
    organization: (orgSlug: string) => `/organization/${orgSlug}`,
    search: (query?: string) => withQuery('/discover', { q: query }),
    discover: (params?: { q?: string; type?: string; resource_types?: string; saved?: string }) => withQuery('/discover', params),
    resources: () => '/resources',
    plans: () => '/plans',
    /** The learner's map, where phases are added; with a phase, open at that phase. Plain /plans opens the current phase instead. */
    planMap: (phaseId?: string) => phaseId ? withQuery('/plans', { phase: phaseId }) : '/plans?map',
    plan: (planSlug: string) => `/plans/${encodeURIComponent(planSlug)}`,
    /** One phase of the learner's plan, and its budget. */
    phase: (phaseId: string) => `/plans/phase/${encodeURIComponent(phaseId)}`,
    phaseBudget: (phaseId: string) => `/plans/phase/${encodeURIComponent(phaseId)}/budget`,
    phaseSuggestions: (phaseId: string) => `/plans/phase/${encodeURIComponent(phaseId)}/suggestions`,
    /** A phase's threshold (PL-13): opened from the phase page, or from the map (`from=map`) so going back returns there (TR-01). */
    phaseThreshold: (phaseId: string, from?: 'map') => withQuery(`/plans/phase/${encodeURIComponent(phaseId)}/threshold`, from ? { from } : {}),
    /** Someone's plan they shared with you in their My people. */
    sharedPlan: (userUuid: string) => `/plans/shared/${encodeURIComponent(userUuid)}`,
    sharedThreshold: (userUuid: string, phaseId: string) => `/plans/shared/${encodeURIComponent(userUuid)}/threshold/${encodeURIComponent(phaseId)}`,
    /** A plan learners can join, as Discover shows it; also the criteria page of the badge it earns. */
    discoverPlan: (templateUuid: string) => `/discover/plans/${encodeURIComponent(templateUuid)}`,
    /** A collection of plans an organization offers learners. */
    discoverCollection: (collectionUuid: string) => `/discover/collections/${encodeURIComponent(collectionUuid)}`,
    /** A resource opens as a sheet over Discover. */
    resource: (resourceUuid: string) => withQuery('/discover', { r: resourceUuid.replace(/^resource_/, '') }),
    user: (username: string) => `/user/${username}`,
    userProjects: (username: string) => `/user/${username}/projects`,
    userProjectDetail: (username: string, slug: string) => `/user/${username}/projects/${encodeURIComponent(slug)}`,
    userResume: (username: string) => `/user/${username}/resume`,
    userPortfolioPost: (username: string, slug: string) => `/user/${username}/portfolio/${slug}`,
    userTimeline: (username: string) => `/user/${username}/timeline`,
    store: {
      root: () => '/store',
      offer: (offerId: string) => `/store/offers/${offerId}`,
    },
    account: {
      root: () => '/account',
      page: (subpage: string) => `/account/${subpage}`,
    },
    /** The org admin side, by tab: Home, Plans (Plans, Discover, Assignments, Requirements), People, Insights, Content, Organization. */
    admin: {
      root: () => '/admin',
      /** One Plans tab's page; with no tab, the org's plans. */
      plans: (tab: PlansTabId = 'plans') => PLANS_TAB_PATHS[tab],
      assignments: () => PLANS_TAB_PATHS.assignments,
      // The grading stack: `objective` is a step's template key (step_key), `planObjective` one goal step's uuid.
      // From 'assignment' it goes back to the assignment rather than the list; from 'group', to that group's step (CN-101).
      planReview: (params: { assignment: string; objective?: string | null; planObjective?: string | null; activity?: string | null; focus?: string | null; from?: 'assignment' | 'group' | null; group?: number | null }) =>
        withQuery('/admin/plans/review', { assignment: params.assignment, step_key: params.objective, step: params.planObjective, activity: params.activity, focus: params.focus, from: params.from, group: params.group ? String(params.group) : null }),
      // One assignment (a template handed to a group or a person): its plan, or its learners.
      planAssignment: (assignmentUuid: string, subpage: 'plan' | 'learners' = 'plan') => subpage === 'plan'
        ? `/admin/plans/assignments/${encodeURIComponent(assignmentUuid)}` : `/admin/plans/assignments/${encodeURIComponent(assignmentUuid)}/${subpage}`,
      livePlan: (planUuid: string, subpage = 'overview') => subpage === 'overview' ? `/admin/plans/live/${encodeURIComponent(planUuid)}` : `/admin/plans/live/${encodeURIComponent(planUuid)}/${encodeURIComponent(subpage)}`,
      /** A learner's plan feed: their plan from the staff side, its chat open. People's "Open feed" lands here. */
      learnerFeed: (planUuid: string) => `/admin/plans/live/${encodeURIComponent(planUuid)}?chat=plan`,
      /**
       * Threads: everyone you share a thread with (learners, staff, groups, all staff, the
       * organization), one open beside the list, maybe on one plan (an assignment, for a group)
       * and one of its steps.
       */
      threads: {
        root: (params?: { invite?: 'learner' | 'staff' }) => withQuery('/admin/threads', params),
        /** A learner's thread; from an assignment, its plan there and a step by template key (CN-96). */
        person: (userId: number, plan?: string | null, step?: string | null, fromGroup?: number | null, from?: { assignment?: string | null; stepKey?: string | null }) =>
          withQuery(`/admin/threads/people/${userId}`, { plan, step, from_group: fromGroup ? String(fromGroup) : null, assignment: from?.assignment, step_key: from?.assignment ? from.stepKey : null }),
        group: (groupId: number, plan?: string | null, step?: string | null) => withQuery(`/admin/threads/groups/${groupId}`, { plan, step }),
        staff: () => '/admin/threads/staff',
        org: () => '/admin/threads/org',
      },
      /** Profiles under Threads, opened from a thread's header: a person's, a group's and the organization's. */
      people: {
        /** The list moved to Threads. */
        root: (params?: { invite?: 'learner' | 'staff' }) => withQuery('/admin/threads', params),
        user: (username: string, tab?: PersonTab) =>
          withQuery(`/admin/threads/profiles/people/${encodeURIComponent(username)}`, { tab: tab === 'overview' ? null : tab }),
        /** A supported learner's Education Plan and Profile report. */
        epp: (username: string) => `/admin/threads/profiles/people/${encodeURIComponent(username)}/epp`,
        /** A frozen Education Plan and Profile record, which outlives the learner's account. */
        /** Every learner the school supports and where their Education Plan and Profile stands. */
        eppCaseload: (mine?: boolean) => withQuery('/admin/threads/profiles/epp', { mine: mine ? '1' : null }),
        eppRecord: (recordUuid: string) => `/admin/threads/profiles/epp/${encodeURIComponent(recordUuid)}`,
        /** A group: its people, its plans (one assignment's grid), or its join links. */
        group: (groupId: string | number, view?: GroupView, assignment?: string | null) =>
          withQuery(`/admin/threads/profiles/groups/${encodeURIComponent(String(groupId))}`, { view, assignment: view === 'plans' ? assignment : null }),
        org: (tab?: OrgTab) => withQuery('/admin/threads/profiles/org', { tab: tab === 'overview' ? null : tab }),
      },
      // Template uuids kept their old program uuids.
      template: (templateUuid: string) => `/admin/plans/${encodeURIComponent(templateUuid)}`,
      /** A plan collection under Plans. */
      planCollection: (collectionUuid: string) => `/admin/plans/collections/${encodeURIComponent(collectionUuid)}`,
      /** Plans › Discover: what other organizations share, optionally searched. */
      discover: (q?: string | null) => withQuery(PLANS_TAB_PATHS.discover, { q }),
      /** Plans › Discover narrowed to plans counting toward these requirements of a framework (such as its flagged gaps). */
      discoverCovering: (frameworkUuid: string, nodeUuids: string[]) => withQuery(PLANS_TAB_PATHS.discover, { fw: frameworkUuid, covers: nodeUuids.join(',') }),
      /** A plan or collection another organization shares, as Discover shows it. */
      discoverPlan: (templateUuid: string) => `/admin/plans/discover/plan/${encodeURIComponent(templateUuid)}`,
      discoverCollection: (collectionUuid: string) => `/admin/plans/discover/collection/${encodeURIComponent(collectionUuid)}`,
      /** Plans › Requirements: the org's requirement frameworks. */
      requirements: () => PLANS_TAB_PATHS.requirements,
      /** One framework under Plans › Requirements: its tree (any subpage but edit, kept from the old tabs), or editing it. */
      requirementFrameworkPlans: frameworkPage,
      // Insights: dashboards about the organization, one plan, group, learner or requirement framework; reports by group.
      /** The organization's dashboards; `dashboard` opens one of them. */
      /** Opportunities: a coming-soon page for now. */
      opportunities: () => '/admin/opportunities',
      insights: (dashboard?: string | null) => withQuery('/admin/insights', { d: dashboard || null }),
      /** A plan, group, learner or framework dashboard, for one of them (`key`); without it the first one the viewer can open. */
      insightsScope: (scope: 'plan' | 'group' | 'learner' | 'framework', key?: string | null, dashboard?: string | null) =>
        withQuery(`/admin/insights/${scope}${key ? `/${encodeURIComponent(key)}` : ''}`, { d: dashboard || null }),
      /** The capture log, optionally narrowed to one dashboard. */
      /** Every learner's Education Plan and Profile (PL-7), for organizations that use school records. */
      insightsEpp: (group?: string | null) => withQuery('/admin/insights/epp', { group: group || null }),
      insightsCaptures: (dashboard?: string | null) => withQuery('/admin/insights/captures', { d: dashboard || null }),
      insightsCapture: (captureUuid: string) => `/admin/insights/captures/${encodeURIComponent(captureUuid)}`,
      /** Engagement by group (a placeholder for now). */
      insightsEngagement: () => '/admin/insights/engagement',
      /** Old coverage page; it redirects to Plans › Requirements. */
      insightsCoverage: () => '/admin/insights/coverage',
      /** Old evidence page; it redirects to the requirement framework dashboards. */
      insightsEvidence: (groupId?: string | number | null) => withQuery('/admin/insights/evidence', { group: groupId == null ? null : String(groupId) }),
      /** Old name for `requirementFrameworkPlans`; frameworks moved from Insights to Plans › Requirements. */
      requirementFramework: frameworkPage,
      resources: {
        root: () => '/admin/resources',
        library: () => '/admin/resources/library',
        channel: (channelUuid: string) => `/admin/resources/channel/${encodeURIComponent(channelUuid)}`,
        item: (resourceUuid: string) => `/admin/resources/item/${encodeURIComponent(resourceUuid)}`,
      },
      organization: {
        general: () => '/admin/org/settings/general',
        branding: () => '/admin/org/settings/branding',
        /** The organization's public page: story, highlights, links, which plans show, and listing in Discover. */
        publicPage: () => '/admin/org/settings/public-page',
        sso: () => '/admin/org/settings/sso',
        messaging: () => '/admin/org/settings/messaging',
        /** The carousel learners see on Discover. */
        discover: () => '/admin/org/settings/discover',
        plan: () => '/admin/org/settings/plan',
        /** The server address and steps for connecting Claude, and the admin's connections. */
        claude: () => '/admin/org/settings/claude',
        /** Connecting the school's Canvas (LTI 1.3): what its Canvas admin needs and what they paste back. */
        canvas: () => '/admin/org/settings/canvas',
      },
      payments: {
        overview: () => '/admin/payments/overview',
        offers: () => '/admin/payments/offers',
        groups: () => '/admin/payments/groups',
        configuration: () => '/admin/payments/configuration',
      },
    },
  },
} as const
