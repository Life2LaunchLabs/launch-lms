import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { assertActualApp } from './auth'

const fixture = JSON.parse(readFileSync('.playwright/learner-flow.json', 'utf8'))
const orgPath = `/orgs/${fixture.org_slug}`
const frameworkPath = (uuid: string, tab: string) => `${orgPath}/admin/plans/requirements/${uuid}/${tab}`
// Goals have no slug; the seed writes goal_uuid (equal to the old plan uuid).
const goalId: string = fixture.goal_uuid || fixture.plan_uuid || fixture.plan_slug

async function capture(page: Page, info: TestInfo, name: string) {
  const screenshot = await page.screenshot({ path: info.outputPath(name), fullPage: true, animations: 'disabled' })
  await info.attach(`synthetic-review:${name}`, { body: screenshot, contentType: 'image/png' })
}

async function freshFramework(page: Page, levels: any[] = []) {
  const loaded = page.waitForResponse((response) => response.url().includes(`/requirement-frameworks/${fixture.framework_uuid}?`) && response.request().method() === 'GET')
  await page.goto(frameworkPath(fixture.framework_uuid, 'spec'))
  await assertActualApp(page)
  const response = await loaded
  const authorization = (await response.request().allHeaders()).authorization
  const api = response.url().split(`/requirement-frameworks/${fixture.framework_uuid}`)[0]
  const root = `root-${randomUUID()}`, domain = `domain-${randomUUID()}`, leaf = `leaf-${randomUUID()}`
  const nodes = [
    { node_uuid: root, code: 'HS.HECPS', title: 'Career Path Skills', metadata: { source: 'page 1' } },
    { node_uuid: domain, parent_node_uuid: root, code: 'HS.HECPS.D', title: 'Workforce Readiness' },
    { node_uuid: leaf, parent_node_uuid: domain, code: 'HS.HECPS.D.2', title: 'Resume and portfolio', metadata: { source: 'page 4' } },
  ]
  const created = await page.request.post(`${api}/requirement-frameworks`, { headers: { authorization }, data: { org_id: fixture.org_id, name: 'Imported framework browser test', source_metadata: { source_url: 'https://example.org/standards', requirement_levels: levels }, nodes } })
  expect(created.ok()).toBe(true)
  const framework = await created.json()
  return { framework, nodes, authorization, url: `${api}/requirement-frameworks/${framework.framework_uuid}?org_id=${fixture.org_id}` }
}

test('framework.manual: an imported hierarchy is editable and publishing keeps its codes', async ({ page }, info) => {
  test.setTimeout(60_000)
  const { framework, nodes, url, authorization } = await freshFramework(page)
  await page.goto(frameworkPath(framework.framework_uuid, 'edit'))
  await expect(page.getByText('Editing the draft of version 1')).toBeVisible()
  await page.getByRole('button', { name: 'Expand all' }).click()
  await page.getByRole('button', { name: /Resume and portfolio/ }).click()
  await expect(page.getByLabel('Code', { exact: true })).toHaveValue('HS.HECPS.D.2')
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
  await page.getByLabel('Description', { exact: true }).fill('Teacher-reviewed portfolio evidence')
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible()
  await capture(page, info, 'manual-framework-edit.png')
  const saved = await (await page.request.get(url, { headers: { authorization } })).json()
  expect(saved.nodes.map((node: any) => [node.node_uuid, node.parent_node_uuid, node.code, node.metadata])).toEqual(nodes.map((node) => [node.node_uuid, node.parent_node_uuid || null, node.code, node.metadata || {}]))
  expect(saved.nodes[2].description).toBe('Teacher-reviewed portfolio evidence')
  await page.getByRole('button', { name: 'Publish version 1' }).click()
  await expect(page).toHaveURL(new RegExp(`/requirements/${framework.framework_uuid}/plans$`))
  await expect(page.getByText('Live · version 1')).toBeVisible()
  const published = await (await page.request.get(url, { headers: { authorization } })).json()
  expect(published.status).toBe('published')
  expect(published.nodes).toEqual(saved.nodes)
})

test('framework.generated: old levels become each group\'s numbering and generate the codes', async ({ page }) => {
  test.setTimeout(60_000)
  const levels = ['Subject', 'Domain', 'Standard'].map((name, index) => ({ level_uuid: `level-${randomUUID()}`, name, code_style: index === 0 ? 'upper_alpha' : 'decimal', metadata_fields: [] }))
  const { framework } = await freshFramework(page, levels)
  expect(framework.source_metadata.requirement_levels).toBeUndefined()
  expect(framework.source_metadata.numbering).toBe('upper_alpha')
  expect(framework.nodes.map((node: any) => [node.code, node.numbering])).toEqual([['A', 'decimal'], ['A.1', 'decimal'], ['A.1.1', 'custom']])
  await page.goto(frameworkPath(framework.framework_uuid, 'plans'))
  await page.getByPlaceholder('Find a requirement or code').fill('A.1.1')
  await page.getByRole('tree', { name: 'Requirements' }).getByRole('button', { name: /Resume and portfolio/ }).click()
  await expect(page.getByRole('complementary', { name: 'Requirement details' }).getByRole('heading', { name: 'Resume and portfolio' })).toBeVisible()
  await page.goto(frameworkPath(framework.framework_uuid, 'edit'))
  await page.getByRole('button', { name: 'Expand all' }).click()
  await page.getByRole('button', { name: /Resume and portfolio/ }).click()
  await expect(page.getByLabel('Generated requirement code')).toHaveText('A.1.1')
})

test('framework.list: Requirements lists frameworks with coverage and opens coverage by plan', async ({ page }, info) => {
  test.setTimeout(60_000)
  const listed = page.waitForResponse((response) => response.url().includes('/requirement-frameworks?') && response.url().includes('with_coverage=true') && response.request().method() === 'GET')
  await page.goto(`${orgPath}/admin/plans/requirements`)
  await assertActualApp(page)
  expect((await listed).ok()).toBe(true)
  await expect(page.getByRole('link', { name: 'Add from Discover' })).toHaveAttribute('href', /\/admin\/plans\/discover#frameworks$/)
  await expect(page.getByRole('button', { name: 'Create framework' })).toBeVisible()
  const row = page.getByRole('list', { name: 'Requirement frameworks' }).getByRole('link').filter({ hasText: 'Manual code editor test' }).first()
  await expect(row).toContainText(/\d+ of \d+ covered by \d+ templates?/)
  await expect(row).not.toContainText('view only')
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
  await capture(page, info, 'requirements-list.png')

  await page.getByRole('searchbox', { name: 'Search frameworks' }).fill('no framework is called this')
  await expect(page.getByText('No frameworks match.')).toBeVisible()
  await page.getByRole('button', { name: 'Clear search' }).click()

  await row.click()
  await expect(page).toHaveURL(new RegExp(`/admin/plans/requirements/${fixture.framework_uuid}/plans$`))
  await expect(page.getByRole('button', { name: /Covered by/ })).toBeVisible()
  await expect(page.getByRole('tree', { name: 'Requirements' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Create framework' })).toHaveCount(0)
  await capture(page, info, 'framework-coverage-by-plan.png')
})

test('framework.flags: flagged gaps open Discover filtered to plans that cover them', async ({ page }, info) => {
  test.setTimeout(60_000)
  const { framework, nodes, url, authorization } = await freshFramework(page)
  const flagsUrl = url.replace(`/requirement-frameworks/${framework.framework_uuid}?`, `/requirement-frameworks/${framework.framework_uuid}/flags?`)
  expect((await page.request.put(flagsUrl, { headers: { authorization }, data: { node_uuids: [nodes[2].node_uuid] } })).ok()).toBe(true)
  await page.goto(frameworkPath(framework.framework_uuid, 'plans'))
  await assertActualApp(page)
  await page.getByRole('tab', { name: /Flagged · 1/ }).click()
  await expect(page.getByRole('tree', { name: 'Requirements' }).getByRole('button', { name: /Resume and portfolio/ })).toBeVisible()
  await page.getByRole('link', { name: 'Find plans for them' }).click()
  await expect(page).toHaveURL(/\/admin\/plans\/discover\?.*covers=/)
  const filter = page.getByTestId('discover-covers-filter')
  await expect(filter).toContainText('HS.HECPS.D.2 Resume and portfolio')
  await expect(page.getByText(/No shared plan covers this requirement yet|Covers 1 of 1/).first()).toBeVisible()
  await capture(page, info, 'discover-covering-flags.png')
  await filter.getByRole('button', { name: 'Clear the requirements filter' }).click()
  await expect(page).toHaveURL(/\/admin\/plans\/discover$/)
  await expect(page.getByTestId('discover-covers-filter')).toHaveCount(0)
})

test('start.requirements: a library framework can be picked at /start, with no plans step during the beta', async ({ page }, info) => {
  test.setTimeout(60_000)
  const { framework, authorization, url } = await freshFramework(page)
  const name = `Start framework ${randomUUID().slice(0, 8)}`
  expect((await page.request.patch(url, { headers: { authorization }, data: { name } })).ok()).toBe(true)
  for (const action of ['publish', 'publish-to-library']) {
    const response = await page.request.post(url.replace(`/${framework.framework_uuid}?`, `/${framework.framework_uuid}/${action}?`), { headers: { authorization } })
    expect(response.ok()).toBe(true)
  }
  await page.goto('/start')
  await page.evaluate(() => window.sessionStorage.removeItem('l2l_start'))
  await page.reload()
  await page.getByRole('button', { name: 'Skip intro' }).click()
  await page.getByRole('radio', { name: /Teacher or counselor/ }).click()
  await page.getByRole('button', { name: /Continue/ }).click()
  await expect(page.getByRole('heading', { name: 'Working toward requirements?' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Skip for now' })).toBeVisible()
  await page.getByRole('radio', { name: new RegExp(name) }).click()
  await capture(page, info, 'start-requirements.png')
  await page.getByRole('button', { name: /Continue/ }).click()
  // During the beta there's no plans pick at /start: the framework goes straight on to the account.
  await expect(page.getByRole('heading', { name: 'Start with a few plans' })).toHaveCount(0)
  await page.evaluate(() => window.sessionStorage.removeItem('l2l_start'))
})

test('goals.invitation: organization and personal inviter are visible with the role', async ({ page }, info) => {
  test.setTimeout(60_000)
  await page.goto(`${orgPath}/plans`)
  await assertActualApp(page)
  // Invitation cards use a shared bordered row rather than a semantic article.
  const organizationRow = page.getByText('Organization invitation test', { exact: true }).locator('..').locator('..')
  await expect(organizationRow).toContainText(fixture.org_name)
  const personalRow = page.getByText('Personal invitation test', { exact: true }).locator('..').locator('..')
  await expect(personalRow).toContainText('Personal Inviter')
  await expect(personalRow).toContainText('Help as Viewer')
  await expect(page.getByText('A goal for you', { exact: true })).toHaveCount(0)
  // A plan shared with the learner is read in full before they answer (PN-07).
  await expect(organizationRow.getByRole('button', { name: 'Read it', exact: true })).toBeEnabled()
  await capture(page, info, 'goal-inviting-organization.png')
  await organizationRow.getByRole('button', { name: 'Read it', exact: true }).click()
  const preview = page.getByRole('dialog')
  await expect(preview.getByText('Shared with you', { exact: true })).toBeVisible()
  await expect(preview.getByText('Organization invitation test', { exact: true })).toBeVisible()
  await expect(preview.getByRole('button', { name: 'Add to my goals' })).toBeEnabled()
  await preview.getByRole('button', { name: 'Not now', exact: true }).click()
  await expect(organizationRow.getByRole('button', { name: 'Read it', exact: true })).toBeVisible()
})

test('goals.path: pending work looks finished and activity plays without navigation or Coach', async ({ page }, info) => {
  test.setTimeout(60_000)
  await page.goto(`${orgPath}/plans/${goalId}`)
  await assertActualApp(page)
  const pending = page.locator(`[data-step-shell="${fixture.pending_uuid}"]`)
  const active = page.locator(`[data-step-shell="${fixture.activity_uuid}"]`)
  await expect(pending).toContainText('Waiting on review')
  // The goal page's D-1 cards (DEV-323): handed-in work waits, the activity is Up next, and each opens its tray.
  await expect(pending.locator('[data-step-state="waiting"]')).toBeVisible()
  await expect(active.locator('[data-step-state="up-next"]')).toBeVisible()
  await pending.getByRole('button', { name: /Welcome submission/ }).click()
  const pendingTray = page.locator(`[data-step-tray="${fixture.pending_uuid}"]`)
  await expect(pendingTray.getByText('Handed in. Waiting on review.', { exact: true })).toBeVisible()
  await expect(pendingTray.getByRole('button', { name: /Start|Continue/ })).toHaveCount(0)
  await expect(pendingTray.getByRole('button', { name: 'Ask Coach', exact: true })).toHaveCount(0)
  await capture(page, info, 'step-waiting-review.png')
  await pendingTray.getByRole('button', { name: 'Close', exact: true }).click()
  const activeTray = page.locator(`[data-step-tray="${fixture.activity_uuid}"]`)
  await active.getByRole('button', { name: /^Practice activity/ }).first().click()
  await activeTray.getByRole('button', { name: 'Ask Coach', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Coach', exact: true })).toBeVisible()
  const composer = page.getByLabel('Ask a question or search Life2Launch')
  await expect(composer).toBeVisible()
  await composer.fill('A draft to keep while practicing')
  // Tuck Coach, then enter through the real activity action using client navigation. Asking Coach closes the
  // step's tray (Coach covers the panel on desktop and the sheet on a phone), so open it again.
  await page.getByRole('button', { name: 'Show the page', exact: true }).click()
  if (!(await activeTray.isVisible())) await active.getByRole('button', { name: /^Practice activity/ }).first().click()
  await activeTray.getByRole('button', { name: /^(Start|Continue)$/ }).click()
  await expect(page.locator('[data-focused-activity]')).toBeVisible({ timeout: 30_000 })
  await expect(page.locator('[data-learning-activity-surface]')).toBeVisible()
  await expect(page.getByText('Take a moment to practice.', { exact: true })).toBeVisible()
  await expect(page.locator('.hub-shell')).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Coach', exact: true })).not.toBeVisible()
  await expect(page.locator('.org-page-layout')).toHaveCount(0)
  const box = (await page.locator('[data-learning-activity-surface]').boundingBox())!
  expect(box.x).toBe(0)
  expect(box.y).toBe(0)
  expect(box.width).toBe(page.viewportSize()!.width)
  expect(box.height).toBe(page.viewportSize()!.height)
  await capture(page, info, 'focused-activity.png')
  await page.getByRole('button', { name: 'Close activity', exact: true }).click()
  await expect(page).toHaveURL((url) => url.pathname.endsWith(`/plans/${goalId}`))
  await expect(page.locator('.hub-shell')).toBeVisible()
  await page.getByRole('button', { name: /Open Coach/ }).click()
  await expect(composer).toBeVisible()
  await expect(composer).toHaveValue('A draft to keep while practicing')
})
