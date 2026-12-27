import { expect, test, type Page } from '@playwright/test'
import { importRecipe, LOAF, watch } from './helpers'

let done: () => void
test.beforeEach(({ page }) => { done = watch(page) })
test.afterEach(() => done())

async function bake(page: Page, recipe: string, change: string) {
  await page.goto(recipe)
  await page.getByRole('button', { name: 'Start baking' }).click()
  for (let step = 1; step < 4; step++) { await expect(page.getByRole('heading', { name: `Step ${step} of 4` })).toBeVisible(); await page.getByRole('button', { name: 'Done, next step' }).click() }
  await page.getByRole('button', { name: 'Done, finish the bake' }).click()
  await page.getByRole('group', { name: 'Overall' }).locator('label').nth(3).click()
  await page.getByText('Rate the details').click()
  await page.getByRole('group', { name: 'Crust' }).locator('label').nth(1).click()
  await page.getByLabel('What to change next time').fill(change)
  await page.getByRole('button', { name: 'Save result' }).click()
  await expect(page.getByText('Result saved.')).toBeVisible()
}

test('rates the details, reminds next time and compares two bakes', async ({ page }) => {
  await importRecipe(page, LOAF)
  const recipe = page.url()
  await bake(page, recipe, 'More salt')
  await page.goto(recipe)
  await expect(page.getByText('From your last bake: More salt')).toBeVisible()
  await bake(page, recipe, 'Less water')
  await page.goto('./#activity')
  await page.getByRole('button', { name: 'Bakes' }).click()
  await page.getByRole('checkbox').first().check()
  await page.getByRole('checkbox').nth(1).check()
  await page.getByRole('button', { name: 'Compare two bakes' }).click()
  await expect(page.getByRole('cell', { name: 'More salt' })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'Less water' })).toBeVisible()
  await expect(page.getByRole('row', { name: /Crust 2 of 5 2 of 5/ })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})

test('answers from the recipe, in two modes, and hands the rest over', async ({ page }) => {
  await importRecipe(page, LOAF)
  await page.getByRole('link', { name: 'Ask Crumbs' }).click()
  await page.getByLabel('Your question').fill('My kitchen is 34°C. What changes?')
  await page.getByRole('button', { name: 'Ask', exact: true }).click()
  await expect(page.getByText(/about 40% of the time/)).toBeVisible()
  await page.getByRole('button', { name: 'Child' }).click()
  await expect(page.getByText('It will be faster. Look at the dough early.')).toBeVisible()
  await page.getByLabel('Your question').fill('Can I freeze it?')
  await page.getByRole('button', { name: 'Ask', exact: true }).click()
  await expect(page.getByText('Crumbs has no rule for this one.', { exact: false })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Child' })).toHaveAttribute('aria-pressed', 'true')
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})
