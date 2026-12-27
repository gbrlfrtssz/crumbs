import { expect, type Page } from '@playwright/test'

/** Fails a test when the page logs an error, even if every step passed. */
export function watch(page: Page, expected?: RegExp) {
  const problems: string[] = []
  page.on('pageerror', error => problems.push(error.message))
  page.on('console', message => { if (message.type() === 'error' && !expected?.test(message.text())) problems.push(message.text()) })
  return () => expect(problems).toEqual([])
}
export async function importRecipe(page: Page, text: string) {
  await page.goto('./#import-text')
  await page.getByLabel('Recipe text').fill(text)
  await page.getByRole('button', { name: 'Read recipe' }).click()
  await page.getByRole('button', { name: 'Save to library' }).click()
  await expect(page.getByLabel('Technical summary')).toBeVisible()
}
export const LOAF = `Test loaf
Makes: 1 loaf
Ingredients
500 g bread flour
350 g water
100 g active starter
10 g salt
Method
1. Mix the flour, water, starter and salt. Rest for 30 minutes.
2. Bulk ferment for 5 hours at 24°C.
3. Shape the dough.
4. Bake at 240°C for 40 to 50 minutes.`
export async function addStarter(page: Page, name: string) {
  await page.goto('./#new-starter')
  await page.getByLabel('Name').fill(name)
  await page.getByRole('button', { name: 'Save starter' }).click()
  await expect(page.getByRole('heading', { name })).toBeVisible()
}
