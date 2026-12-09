import { expect, type Page } from '@playwright/test'

/** Says something in the coach thread's chat bar (an own-words card takes it as the answer). */
export async function sayInThread(page: Page, text: string) {
  const bar = page.locator('[data-coach-thread] form input').last()
  await expect(bar).toBeEnabled()
  await bar.fill(text)
  await page.getByRole('button', { name: 'Send' }).click()
}

/** The live card's Done. */
export async function doneInThread(page: Page) {
  await page.getByRole('button', { name: /^Done/ }).last().click()
}

/** Names the goal on the setup thread's first card and moves on (it's a coach activity now, Henry 2026-12-08). */
export async function nameGoal(page: Page, title: string) {
  await expect(page.locator('[data-coach-thread]')).toBeVisible()
  await sayInThread(page, title)
  await expect(page.locator('[data-question-card]').last()).toContainText(title)
  await doneInThread(page)
  await expect(page.getByText('Why does it matter to you?').last()).toBeVisible()
}

/** Starts a goal from "Create your own", names it, skips the rest of the setup thread and lands on the goal. */
export async function launchGoal(page: Page, title: string) {
  const started = page.waitForResponse((response) => /\/goals\/launch$/.test(new URL(response.url()).pathname) && response.request().method() === 'POST')
  await page.getByRole('button', { name: /create your own/i }).filter({ visible: true }).first().click()
  const response = await started
  const launch = await response.json()
  const goalUuid: string = launch.goal.goal_uuid
  await expect(page).toHaveURL((url) => url.pathname.endsWith(`/plans/${goalUuid}/launch`))
  await nameGoal(page, title)
  await page.getByRole('button', { name: 'Skip to my goal' }).click()
  await expect(page).toHaveURL((url) => url.pathname.endsWith(`/plans/${goalUuid}`))
  // A learner's own goal keeps its options under one ⋯ on the header (New goal round 1).
  await expect(page.getByRole('button', { name: 'Goal options' })).toBeVisible()
  return {
    goalUuid,
    authorization: (await response.request().allHeaders()).authorization,
    api: response.url().replace(/goals\/launch$/, ''),
  }
}
