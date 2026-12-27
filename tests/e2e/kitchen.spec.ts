import { expect, test } from '@playwright/test'
import { importRecipe, LOAF, watch } from './helpers'

let done: () => void
test.beforeEach(({ page }) => { done = watch(page) })
test.afterEach(() => done())

test('registers flours and an oven, compares them and notes them in a bake', async ({ page }) => {
  await importRecipe(page, LOAF)
  const recipe = page.url()
  for (const [name, protein] of [['Strong flour', '13'], ['Soft flour', '9,5']]) {
    await page.goto('./#new-ingredient')
    await page.getByLabel('Name').fill(name!)
    await page.getByLabel('Protein, %').fill(protein!)
    await page.getByRole('button', { name: 'Save ingredient' }).click()
    await expect(page.getByRole('link', { name: `Open ${name}` })).toBeVisible()
  }
  await page.getByLabel('First').selectOption({ label: 'Strong flour' })
  await page.getByLabel('Second').selectOption({ label: 'Soft flour' })
  await expect(page.getByText('Strong flour is stronger')).toBeVisible()
  await expect(page.getByText('9.5%', { exact: true })).toBeVisible()

  await page.goto('./#new-equipment')
  await page.getByLabel('Name').fill('Home oven')
  await page.getByLabel('Dial set to, °C').fill('200')
  await page.getByRole('button', { name: 'Save equipment' }).click()
  await expect(page.getByRole('alert')).toContainText('Add both')
  await page.getByLabel('Oven thermometer reads, °C').fill('185')
  await page.getByRole('button', { name: 'Save equipment' }).click()
  await expect(page.getByText(/measured 15°C cooler/)).toBeVisible()

  await page.goto(recipe)
  await expect(page.getByText('Set Home oven to 255°C')).toBeVisible()
  await page.getByRole('button', { name: 'Start baking' }).click()
  await page.getByText('What you used').click()
  await page.getByLabel('bread flour').selectOption({ label: 'Strong flour' })
  await page.getByLabel('Home oven').check()
  // A reload in the same instant would cancel the write.
  await page.waitForTimeout(400)
  await page.reload()
  await page.getByText('What you used').click()
  await expect(page.getByLabel('Home oven')).toBeChecked()
  await page.goto('./#ingredients')
  await page.getByRole('link', { name: 'Open Strong flour' }).click()
  await expect(page.getByText('Test loaf')).toBeVisible()
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText('Deleted ingredients (1)')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})
