import { expect, test, type Browser, type Page } from '@playwright/test'
import { FakeGitHub } from '../fakeGitHub'
import { importRecipe, LOAF, watch } from './helpers'

async function device(browser: Browser, hub: FakeGitHub, options: object) {
  const context = await browser.newContext(options)
  await context.route('https://api.github.com/**', async route => {
    const request = route.request(), path = request.url().replace('https://api.github.com/repos/gab/data', '')
    const reply = await hub.answer(request.method(), path, request.headers().authorization, request.postData() ?? undefined)
    await route.fulfill({ status: reply.status, body: typeof reply.body === 'string' ? reply.body : Buffer.from(reply.body), headers: { 'access-control-allow-origin': '*' } })
  })
  const page = await context.newPage()
  // The browser itself logs GitHub's answer for a repository that is still empty.
  return { page, context, done: watch(page, /status of 409/) }
}
async function connect(page: Page, token: string) {
  await page.goto('./#sync')
  await page.getByLabel('Repository').fill('https://github.com/gab/data')
  await page.getByLabel('Key').fill(token)
  await page.getByRole('button', { name: 'Connect and sync' }).click()
}

test('keeps two devices the same and asks when both changed one thing', async ({ browser }, info) => {
  const hub = new FakeGitHub(), { viewport, isMobile, hasTouch, userAgent, deviceScaleFactor, baseURL, locale } = info.project.use
  // Routes do not see requests that a service worker makes.
  const options = { viewport, isMobile, hasTouch, userAgent, deviceScaleFactor, baseURL, locale, serviceWorkers: 'block' }
  const phone = await device(browser, hub, options), computer = await device(browser, hub, options)
  await importRecipe(phone.page, LOAF)
  hub.isPrivate = false
  await connect(phone.page, hub.token)
  await expect(phone.page.getByRole('alert')).toContainText('This repository is public')
  hub.isPrivate = true
  await phone.page.getByRole('button', { name: 'Connect and sync' }).click()
  await expect(phone.page.getByText(/Last sync/)).toBeVisible()
  await connect(computer.page, hub.token)
  await expect(computer.page.getByText(/Last sync/)).toBeVisible()
  // This test decides when each device syncs.
  for (const { page } of [phone, computer]) { await page.getByLabel('Sync by itself while Crumbs is open').uncheck(); await page.waitForTimeout(300) }
  await computer.page.goto('./#recipes')
  await expect(computer.page.getByRole('link', { name: /Test loaf/ })).toBeVisible()

  for (const [side, oven] of [[phone, '250'], [computer, '220']] as const) {
    await side.page.goto('./#recipes')
    await side.page.getByRole('link', { name: /Test loaf/ }).click()
    await side.page.getByRole('link', { name: 'Edit' }).click()
    await side.page.getByLabel('Oven, °C (optional)').fill(oven)
    await side.page.getByLabel('What changed? (optional)').fill(`Oven ${oven}`)
    await side.page.getByRole('button', { name: 'Save new version' }).click()
    await expect(side.page.locator('.toast'), side === phone ? 'phone' : 'computer').toContainText('Saved as version 2.')
    await side.page.goto('./#sync')
    await side.page.getByRole('button', { name: 'Sync now' }).click()
    if (side === phone) await expect(side.page.getByText('Synced.')).toBeVisible()
  }
  await expect(computer.page.getByRole('heading', { name: 'Both devices changed this' })).toBeVisible()
  expect(await computer.page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  await computer.page.getByRole('radio', { name: /Other device/ }).check()
  await computer.page.getByRole('button', { name: 'Keep my choices and sync' }).click()
  await expect(computer.page.getByText('Synced.')).toBeVisible()
  await computer.page.goto('./#recipes')
  await computer.page.getByRole('link', { name: /Test loaf/ }).click()
  await expect(computer.page.getByLabel('Technical summary')).toContainText('250°C')
  await expect(computer.page.getByText('Version 3')).toBeVisible()
  phone.done(); computer.done()
  await phone.context.close(); await computer.context.close()
})
