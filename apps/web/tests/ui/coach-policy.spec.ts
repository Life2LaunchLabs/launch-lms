import { expect, test } from '@playwright/test'
import { assertActualApp } from './auth'
import { loadUiTestEnvironment } from './environment'

const environment = loadUiTestEnvironment({ requireCredentials: false })
// Platform pages sit beside Plans: /orgs/<slug>/admin/platform/coach, or /admin/platform/coach on an org host.
const coachPath = environment.plansPath.replace(/plans(\?.*)?$/, 'admin/platform/coach')

test('platform.coach-policy: the coaching team edits the live agent's playbooks, routines and tools, tests it and saves versions', async ({ page }, testInfo) => {
  const browserErrors: string[] = []
  page.on('console', (message) => { if (message.type() === 'error') browserErrors.push(message.text()) })
  page.on('pageerror', (error) => browserErrors.push(error.message))
  const capture = async (name: string) => {
    if (process.env.UI_TEST_CAPTURE === 'true') await page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true })
  }

  await page.goto(coachPath)
  await assertActualApp(page)
  // CO-9: Coach is a set of agents. Tabs are Agents, Routines and Tests; the live agent's card comes first.
  await expect(page.getByRole('navigation', { name: 'Coach' }).getByRole('link')).toHaveCount(3)
  await page.getByRole('link', { name: 'Open' }).first().click()
  await expect(page).toHaveURL(/\/coach\/agents\/[^/]+$/)
  const agentPath = new URL(page.url()).pathname
  await expect(page.getByText('Live', { exact: true }).first()).toBeVisible()
  await capture('coach-agent')

  // Playbooks: the method and Safety are always-on playbooks like any other; a new one is matched by "used when".
  await page.goto(`${agentPath}/playbooks`)
  await expect(page.getByRole('button', { name: /^Method\s*Always/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Safety\s*Always/ })).toBeVisible()
  const title = `Big dreams ${Date.now().toString(36)}`
  await page.getByRole('button', { name: 'New playbook' }).click()
  await page.getByPlaceholder('Big career dreams').fill(title)
  await page.getByPlaceholder(/long-shot career/).fill('A learner wants a long-shot career like pro gaming')
  await page.getByRole('textbox', { name: 'Playbook', exact: true }).fill('Take the dream seriously, then find the first real step.')
  await page.getByRole('button', { name: 'Save playbook' }).click()
  const playbook = page.getByRole('button', { name: new RegExp(`^${title}`) })
  await expect(playbook).toBeVisible()
  await capture('coach-playbooks')
  // Leave the shared test platform as it was.
  await playbook.click()
  page.once('dialog', (dialog) => void dialog.accept())
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(playbook).toHaveCount(0)

  // Routines: the background jobs, each with its instructions and a tier.
  await page.goto(`${coachPath}/routines`)
  const checkIn = page.locator('section').filter({ has: page.getByRole('heading', { name: 'When the learner comes back and a check-in is due' }) })
  const instructions = checkIn.getByRole('textbox', { name: 'Instructions' })
  await expect(instructions).toHaveValue(/warm, plain voice/)
  await expect(checkIn.getByRole('combobox', { name: /Model tier/ })).toHaveText('Standard')
  const original = await instructions.inputValue()
  await instructions.fill(`${original} Mention one win ${Date.now().toString(36)}.`)
  await checkIn.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText(/^Routine saved\./)).toBeVisible()
  await capture('coach-routines')

  // Versions: the routine edit waits as an unsaved change on the live agent until a version is saved;
  // rolling back makes the earlier version current again.
  await page.goto(agentPath)
  await expect(page.getByText('Edited the routine for “The learner comes back and a check-in is due”', { exact: true }).first()).toBeVisible()
  await page.getByPlaceholder('What this version is for (optional)').fill('Mention one win')
  await page.getByRole('button', { name: 'Save as version' }).click()
  await expect(page.getByText(/^Version \d+ saved\./)).toBeVisible()
  await expect(page.getByText('No unsaved changes', { exact: true })).toBeVisible()
  await capture('coach-versions')
  page.once('dialog', (dialog) => void dialog.accept())
  await page.getByRole('button', { name: 'Roll back' }).first().click()
  await expect(page.getByText(/^Version \d+ is current\.$/)).toBeVisible()

  await page.goto(`${coachPath}/routines`)
  await instructions.fill(original)
  await checkIn.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText(/^Routine saved\./).first()).toBeVisible()

  // Tools: plain switches in three groups, with the fixed rules shown read-only.
  await page.goto(`${agentPath}/tools`)
  await expect(page.getByRole('heading', { name: 'What Coach reads' })).toBeVisible()
  const askQuestions = page.getByRole('switch', { name: 'Ask quick questions' })
  await expect(askQuestions).toBeChecked()
  await askQuestions.click()
  await expect(askQuestions).not.toBeChecked()
  await askQuestions.click()
  await expect(askQuestions).toBeChecked()
  await expect(page.getByText('Every reply', { exact: true })).toBeVisible()
  await capture('coach-abilities')

  // Model: keys and tiers; Coach can't be turned on before Standard has a key and a model.
  await page.goto(`${agentPath}/model`)
  await expect(page.getByRole('heading', { name: 'Model tiers' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Standard', exact: true })).toBeVisible()
  await capture('coach-model')

  // Tests: a realistic learner and a rubric; a run grades the draft and shows each response with the judge's evidence.
  await page.goto(`${coachPath}/tests`)
  const testTitle = `Rough shift ${Date.now().toString(36)}`
  await page.getByRole('button', { name: 'New test' }).click()
  await page.getByPlaceholder('Wants to quit after a bad shift').fill(testTitle)
  await page.getByRole('textbox', { name: 'Headline' }).fill('Line cook, saving for culinary school')
  await page.getByRole('textbox', { name: 'What the learner says' }).fill('honestly idk if school is even worth it, tonight was rough')
  await page.getByRole('radio', { name: 'They talk with Coach for a few turns' }).check()
  await page.getByRole('textbox', { name: 'How they act' }).fill('Short, tired answers until Coach asks about the shift itself.')
  await page.getByRole('textbox', { name: 'Line 2', exact: true }).fill('Asks at most one question')
  await page.getByRole('button', { name: 'Save test' }).click()
  const scenario = page.getByRole('button', { name: new RegExp(`^${testTitle}`) })
  await expect(scenario).toBeVisible()
  await page.getByRole('button', { name: 'Run tests on the draft' }).click()
  await expect(page.getByRole('list', { name: 'Results by test' }).getByText(testTitle, { exact: true })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText(/^Musts \d+\/\d+$/).first()).toBeVisible()
  await expect(page.getByRole('cell', { name: /Asks at most one question/ }).first()).toBeVisible()
  await page.getByText('Responses and evidence').first().click()
  await expect(page.getByText(/Learner: ok but i dont really know where to start/).first()).toBeVisible()
  await capture('coach-tests')
  await scenario.click()
  page.once('dialog', (dialog) => void dialog.accept())
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(scenario).toHaveCount(0)

  expect(browserErrors, `Browser errors:\n${browserErrors.join('\n')}`).toEqual([])
})
