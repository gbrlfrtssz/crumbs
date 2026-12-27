import { expect, test } from '@playwright/test'
import { addStarter, watch } from './helpers'

let done: () => void
test.beforeEach(async ({ page }) => { done = watch(page); await page.clock.install({ time: new Date('2027-01-10T08:00:00') }) })
test.afterEach(() => done())

test('shows, snoozes, dismisses and configures notices', async ({ page }) => {
  await addStarter(page, 'Bob')
  await page.getByRole('link', { name: 'Feed', exact: true }).click()
  await page.getByRole('button', { name: 'Save feeding' }).click()
  await expect(page.getByText('Feeding saved.')).toBeVisible()
  await page.clock.fastForward('25:00:00')
  await page.goto('./#home')
  await expect(page.getByText('Bob is due for a feeding.')).toBeVisible()
  await page.getByRole('link', { name: 'Notices, 1 new' }).filter({ visible: true }).click()
  await page.getByRole('button', { name: /Snooze one hour/ }).click()
  await expect(page.getByText('Nothing needs you right now.')).toBeVisible()
  await page.clock.fastForward('01:01:00')
  await page.getByRole('button', { name: /Dismiss/ }).click()
  await page.clock.fastForward('06:00:00')
  await expect(page.getByText('Nothing needs you right now.')).toBeVisible()
  await page.clock.fastForward('06:30:00')
  await expect(page.getByText('Bob is due for a feeding.')).toBeVisible()
  await page.getByRole('checkbox', { name: 'Starters' }).uncheck()
  await expect(page.getByText('Nothing needs you right now.')).toBeVisible()
  await page.waitForTimeout(300)
  await page.reload()
  await expect(page.getByRole('checkbox', { name: 'Starters' })).not.toBeChecked()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})
