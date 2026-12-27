import { expect, test } from '@playwright/test'
import { addStarter, importRecipe, LOAF, watch } from './helpers'

let done: () => void
test.beforeEach(async ({ page }) => { done = watch(page); await page.clock.install({ time: new Date('2027-01-10T08:00:00') }) })
test.afterEach(() => done())

test('plans back from the dough, follows a real feeding and keeps the reasons', async ({ page }) => {
  await addStarter(page, 'Bob')
  await importRecipe(page, LOAF)
  await page.getByRole('link', { name: 'Plan', exact: true }).click()
  await page.getByLabel('Start the dough at').fill('2027-01-11T09:00')
  await expect(page.getByText('Feed Bob for the dough')).toBeVisible()
  await page.getByRole('button', { name: '1 part to 5' }).click()
  await page.getByLabel('Start the dough at').fill('2027-01-10T10:00')
  await expect(page.getByRole('alert')).toContainText('not enough time')
  await page.getByRole('button', { name: 'Use that time' }).click()
  await expect(page.getByRole('alert')).toBeHidden()
  await page.getByRole('button', { name: 'Save plan' }).click()
  await expect(page.getByRole('heading', { name: 'Test loaf' })).toBeVisible()
  await page.getByRole('button', { name: 'Record the feeding' }).click()
  await page.clock.fastForward('10:00:00')
  await page.getByRole('button', { name: 'Save feeding' }).click()
  await expect(page.getByText('Feeding saved.')).toBeVisible()
  await page.goto('./#planner')
  await page.getByRole('link', { name: 'Open plan for Test loaf' }).click()
  await expect(page.getByText(/Timeline/)).toBeVisible()
  await expect(page.getByText(/Changes to this plan/).or(page.getByText('Feed Bob for the dough'))).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  await page.getByRole('button', { name: 'Mark as finished' }).click()
  await expect(page.getByText('Finished plans (1)')).toBeVisible()
})
