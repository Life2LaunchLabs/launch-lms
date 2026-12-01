import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { assertActualApp, loginNormally } from './auth'
import type { UiTestEnvironment } from './environment'

// Seeded by apps/api/scripts/seed_connect.py; the learner's plans come from seed_learner_flow.py.
const fixture = JSON.parse(readFileSync('.playwright/connect.json', 'utf8'))
const orgPath = `/orgs/${fixture.org_slug}`
const ACTIVE_PLAN = 'Focused learner path'
const PENDING_PLAN = 'Organization invitation test'

/** Open a thread from All threads, in the room its latest messages are in (Main thread or My team). */
async function openChat(page: Page, title: string, room: 'Main thread' | 'My team' = 'Main thread') {
  await page.goto(`${orgPath}/connect/threads`)
  await assertActualApp(page)
  await page.getByRole('radio', { name: room }).click()
  // Match the row's title, not its latest line: a line can mention the same name ("A Life2Launch member invited you").
  await page.getByRole('list', { name: room }).getByRole('link').filter({ has: page.getByText(title, { exact: true }) }).first().click()
  await expect(page.getByRole('textbox', { name: 'Message' })).toBeVisible()
  // Nothing on the page scrolls sideways, on desktop or phone.
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
}

const chatPane = (page: Page) => page.getByRole('region', { name: 'Chat', exact: true })

async function send(page: Page) {
  const sent = page.waitForResponse((response) => /\/connect\/chats\/[^/]+\/messages$/.test(new URL(response.url()).pathname) && response.request().method() === 'POST')
  await page.getByRole('button', { name: 'Send message' }).click()
  expect((await sent).ok()).toBe(true)
}

test('connect.direct: a friend\'s chat opens and a reply shows up', async ({ page }) => {
  // A friend from outside the organization: the seeded admin is staff, and staff never message a learner one to one (CN-04).
  // Staff have no My team room (CN-20), so their own chats are in Main thread.
  await openChat(page, fixture.outside_friend.name)
  await expect(chatPane(page).getByText('Want to practice interview questions on Thursday?')).toBeVisible()
  const reply = `Thursday works ${randomUUID().slice(0, 8)}`
  await page.getByRole('textbox', { name: 'Message' }).click()
  await page.keyboard.type(reply)
  await send(page)
  await expect(chatPane(page).getByText(reply)).toBeVisible()
  // The composer stays on screen: the message box is reachable without scrolling.
  await expect(page.getByRole('textbox', { name: 'Message' })).toBeInViewport()
})

test('connect.tagging: / lists only active plans, and a tagged message carries that plan', async ({ page }) => {
  // A chat with tagging: an organization's inbox has topics instead (CN-60), so this uses the friend's chat.
  await openChat(page, fixture.outside_friend.name)
  const box = page.getByRole('textbox', { name: 'Message' })
  await box.click()
  await page.keyboard.type('/')
  const picker = page.getByRole('listbox')
  await expect(picker.getByRole('option', { name: new RegExp(ACTIVE_PLAN) }).first()).toBeVisible()
  await expect(picker.getByRole('option', { name: new RegExp(PENDING_PLAN) })).toHaveCount(0)
  await page.keyboard.type('Focused')
  await page.keyboard.press('Tab')
  const note = `can I start ${randomUUID().slice(0, 8)}?`
  await page.keyboard.type(` ${note}`)
  // The friend can't see the plan, so sending first asks whether to share it; this sends without sharing.
  await page.getByRole('button', { name: 'Send message' }).click()
  const sent = page.waitForResponse((response) => /\/connect\/chats\/[^/]+\/messages$/.test(new URL(response.url()).pathname) && response.request().method() === 'POST' && response.ok())
  await page.getByRole('button', { name: 'Send without sharing' }).click()
  await sent
  // The message shows with the plan's tag. Talk about a plan is filed in the plan's own thread (CN-35), not filtered here.
  const message = chatPane(page).getByText(note).locator('xpath=ancestor::*[contains(., "' + ACTIVE_PLAN + '")][1]')
  await expect(message).toBeVisible()
})

test('CN-120 a bare @ in a chat composer offers the people who read the room at once', async ({ page }) => {
  // The same composer as a group thread's: the friend reads this chat, so typing @ alone offers them before any letter.
  await openChat(page, fixture.outside_friend.name)
  const box = page.getByRole('textbox', { name: 'Message' })
  await box.click()
  await page.keyboard.type('Hi @')
  const picker = page.getByRole('listbox', { name: 'People and organizations' })
  await expect(picker.getByRole('option', { name: new RegExp(fixture.outside_friend.name) })).toBeVisible()
  // "@ " is just an at sign: the list closes and the text stays as typed.
  await page.keyboard.type(' there')
  await expect(picker).toHaveCount(0)
  await expect(box).toHaveText(/Hi @[\s\u200b]+there/)
})

test('connect.staff_home: Connect opens on staff threads, then your assignments, then recent threads (CN-80)', async ({ page }) => {
  await page.goto(`${orgPath}/admin/threads`)
  await assertActualApp(page)
  const home = page.getByRole('region', { name: 'Connect home' })
  await expect(home.getByText('Your staff')).toBeVisible()
  const headings = await home.getByRole('heading', { level: 2 }).allTextContents()
  expect(headings.slice(0, 2)).toEqual(['Your assignments', 'Recent threads'])
  await expect(home.getByRole('link', { name: /Assign a plan/ })).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
})

test('people.feed: one list with conversations on top, and a row opens that person\'s thread', async ({ page }) => {
  // On a phone Connect opens on the staff home; ?list=1 shows the list (it's beside the home on desktop).
  await page.goto(`${orgPath}/admin/threads?list=1`)
  await assertActualApp(page)
  const list = page.getByRole('region', { name: 'People and groups' })
  // The friend who wrote to the admin is in the top section; everyone else follows A to Z.
  const friend = list.getByRole('list', { name: 'New for you' }).getByRole('link', { name: new RegExp(fixture.friend.name) })
  await expect(friend).toBeVisible()
  await expect(list.getByRole('heading', { name: 'Everyone else · A–Z' })).toBeVisible()
  // No separate boxes or Chats/Everyone split any more.
  await expect(page.getByRole('tab', { name: 'Direct' })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Helpers to approve' })).toHaveCount(0)
  await friend.click()
  // A row opens the thread with that person: their name on top (it opens their profile) and a composer.
  const thread = page.getByRole('region', { name: 'Thread' })
  await expect(thread.locator('button[title="Open profile"]')).toContainText(fixture.friend.name)
  await expect(page.getByRole('textbox', { name: 'Message' })).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
  // Their name opens their profile under Connect, with Plans a tab.
  await thread.locator('button[title="Open profile"]').click()
  await expect(page.getByRole('heading', { level: 1, name: new RegExp(fixture.friend.name) })).toBeVisible()
  await page.getByRole('link', { name: /^Plans · \d+$/ }).click()
  await expect(page).toHaveURL(/[?&]tab=plans/)
  // Search finds anyone, people and groups alike.
  await page.goto(`${orgPath}/admin/threads?list=1`)
  await page.getByRole('textbox', { name: /Search people and groups/ }).fill('Casey')
  await expect(page.getByRole('region', { name: 'People and groups' }).getByRole('link', { name: /Casey Reported/ })).toBeVisible()
})

test('connect.reports: admins review a chat report in People and can reopen it', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium-desktop', 'People shows reports beside the list on desktop')
  // Start from an open report even if an earlier browser or attempt stopped after resolving it.
  const listed = page.waitForResponse((response) => response.url().includes('/reports?status=open'))
  await page.goto(`${orgPath}/admin/users`)
  await assertActualApp(page)
  const response = await listed
  const reopened = await page.request.put(response.url().replace(/\?status=open$/, `/${fixture.report.report_uuid}`), {
    headers: { authorization: (await response.request().allHeaders()).authorization }, data: { status: 'open' },
  })
  expect(reopened.ok()).toBe(true)
  await page.reload()
  const panel = page.getByRole('region', { name: /Chat reports/ })
  await expect(panel).toBeVisible()
  const row = panel.getByRole('listitem').filter({ hasText: fixture.report.reason })
  await expect(row.getByText(fixture.report.message)).toBeVisible()
  await expect(row.getByText(`${fixture.report.reporter} reported ${fixture.report.reported}`)).toBeVisible()
  await row.getByRole('button', { name: 'Mark resolved' }).click()
  await expect(page.getByText('Report resolved').first()).toBeVisible()
  // Put it back so the next browser and any retry see the same open report.
  await panel.getByRole('button', { name: 'Resolved', exact: true }).click()
  const resolved = panel.getByRole('listitem').filter({ hasText: fixture.report.reason })
  await expect(resolved.getByText(/Resolved by/)).toBeVisible()
  await resolved.getByRole('button', { name: 'Reopen' }).click()
  await expect(page.getByText('Report reopened').first()).toBeVisible()
  await panel.getByRole('button', { name: 'Open', exact: true }).click()
  await expect(panel.getByRole('listitem').filter({ hasText: fixture.report.reason })).toBeVisible()
})

test('connect.plan_chat: a plan two people share has its own thread, with both sides in the plan\'s Chat', async ({ page, browser }, testInfo) => {
  const shared = fixture.shared_plan
  // No direct chat with her parent stands in for the plan's thread (CN-52). The seeded admin is staff, so their own chats are in Main thread (CN-20).
  await page.goto(`${orgPath}/connect/threads`)
  await assertActualApp(page)
  await page.getByRole('radio', { name: 'Main thread' }).click()
  const list = page.getByRole('list', { name: 'Main thread' })
  await expect(list.getByRole('link').first()).toBeVisible()
  await expect(list.getByRole('link').filter({ has: page.getByText(shared.parent.name, { exact: true }) })).toHaveCount(0)

  // The plan's Chat shows the parent's earlier answer, and her question goes to the same chat.
  const openPlanChat = async () => {
    await page.goto(`${orgPath}/plans/${shared.goal_uuid}`)
    await assertActualApp(page)
    await page.getByRole('button', { name: /^Chat/ }).first().click()
    const panel = page.getByRole('complementary', { name: new RegExp(`about ${shared.title}`) })
    await expect(panel).toBeVisible()
    return panel
  }
  let panel = await openPlanChat()
  await expect(panel.getByText(shared.parent_reply)).toBeVisible()
  const question = `Which school first? ${randomUUID().slice(0, 8)}`
  await panel.getByRole('textbox', { name: 'Message' }).click()
  await page.keyboard.type(question)
  await send(page)
  await expect(panel.getByText(question)).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)

  // The parent answers from the plan's thread in Connect, without tagging the plan.
  const parentContext = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  const parentPage = await parentContext.newPage()
  await loginNormally(parentPage, { email: shared.parent.email, password: shared.parent.password } as UiTestEnvironment)
  // The plan has its own thread in Connect (CN-32): one row in the parent's My team.
  await parentPage.goto(`${orgPath}/connect/threads`)
  await parentPage.getByRole('radio', { name: 'My team' }).click()
  await expect(parentPage.getByRole('list', { name: 'My team' }).getByRole('link').filter({ has: parentPage.getByText(shared.title, { exact: true }) })).toHaveCount(1)
  await openChat(parentPage, shared.title, 'My team')
  await expect(chatPane(parentPage).getByText(question)).toBeVisible()
  await expect(chatPane(parentPage).getByText(shared.parent_reply)).toBeVisible()
  const answer = `Start with the closest one ${randomUUID().slice(0, 8)}`
  await parentPage.getByRole('textbox', { name: 'Message' }).click()
  await parentPage.keyboard.type(answer)
  await send(parentPage)
  await parentContext.close()

  // Her plan's Chat now shows both sides.
  panel = await openPlanChat()
  await expect(panel.getByText(question)).toBeVisible()
  await expect(panel.getByText(answer)).toBeVisible()
  if (process.env.UI_TEST_CAPTURE === 'true') {
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      await page.waitForTimeout(500)
      await page.screenshot({ path: testInfo.outputPath(`plan-chat-${scheme}.png`) })
    }
    await page.goto(`${orgPath}/connect`)
    await expect(page.getByRole('list', { name: 'Recent threads' }).getByRole('link').first()).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath('connect-list-dark.png') })
  }
})
