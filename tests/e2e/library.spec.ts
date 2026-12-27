import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

let problems: string[] = []
test.beforeEach(async ({ page }) => {
  problems = []
  page.on('pageerror', error => problems.push(error.message))
  page.on('console', message => { if (message.type() === 'error') problems.push(message.text()) })
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'What are we baking?' })).toBeVisible()
})
test.afterEach(() => expect(problems).toEqual([]))

async function addLoaf(page: Page, title = 'Country loaf') {
  await page.goto('./#new-recipe')
  await page.getByLabel('Recipe name').fill(title)
  await page.getByLabel('Hours').fill('24')
  await page.getByLabel('Oven, °C (optional)').fill('240')
  const rows = [['Bread flour', '500'], ['Water', '350'], ['Sourdough starter', '100'], ['Salt', '10']]
  await page.getByRole('button', { name: 'Add ingredient' }).click()
  await expect(page.getByLabel('Ingredient 4', { exact: true })).toBeFocused()
  for (const [i, [name, grams]] of rows.entries()) {
    await page.getByLabel(`Ingredient ${i + 1}`, { exact: true }).fill(name!)
    await page.getByLabel(`Grams for ingredient ${i + 1}`).fill(grams!)
  }
  await expect(page.getByLabel('Type of ingredient 3')).toHaveValue('starter')
  await page.getByLabel('Step 1', { exact: true }).fill('Mix and bake.')
  await page.getByRole('button', { name: 'Save recipe' }).click()
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible()
}
const summary = (page: Page) => page.getByLabel('Technical summary')

test('creates a recipe, counts the starter and keeps it after a reload', async ({ page }) => {
  await addLoaf(page)
  await expect(summary(page)).toContainText('72.7%')
  await expect(summary(page)).toContainText('960 g')
  await page.reload()
  await expect(summary(page)).toContainText('72.7%')
  await page.goto('./#home')
  await expect(page.getByText('Your recipes only exist on this device')).toBeVisible()
})

test('works offline, including saving', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'Playwright cannot reload a service worker page offline in WebKit')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await context.setOffline(true)
  await page.reload()
  await addLoaf(page, 'Offline loaf')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Offline loaf' })).toBeVisible()
  expect(await page.evaluate(() => document.fonts.load('20px "Young Serif"').then(faces => faces[0]?.status))).toBe('loaded')
  await context.setOffline(false)
})

test('saves an edit as a version and can return to the original', async ({ page }) => {
  await addLoaf(page)
  await page.getByRole('link', { name: 'Edit' }).click()
  await page.getByLabel('Grams for ingredient 2').fill('375')
  await page.getByLabel('What changed? (optional)').fill('More water')
  await page.getByRole('button', { name: 'Save new version' }).click()
  await expect(summary(page)).toContainText('77.3%')
  await page.getByRole('button', { name: 'View version 1' }).click()
  await expect(summary(page)).toContainText('72.7%')
  await page.getByRole('button', { name: 'Make version 1 current' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Make current' }).click()
  await expect(page.getByText('Current version changed.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'View version 2' })).toBeVisible()
})

test('explains missing fields and keeps the draft', async ({ page }) => {
  await page.goto('./#new-recipe')
  await page.getByRole('button', { name: 'Save recipe' }).click()
  await expect(page.getByRole('alert')).toBeFocused()
  await expect(page.getByRole('alert')).toContainText('Add a recipe name.')
  await page.getByLabel('Recipe name').fill('<b>Rye</b>')
  await page.waitForTimeout(200)
  await page.reload()
  await expect(page.getByLabel('Recipe name')).toHaveValue('<b>Rye</b>')
  await expect(page.getByText('Continuing your unsaved draft')).toBeVisible()
  await page.getByRole('button', { name: 'Discard' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Discard' }).click()
  await expect(page.getByRole('heading', { name: 'Recipes', level: 1 })).toBeVisible()
  await page.goto('./#new-recipe')
  await expect(page.getByLabel('Recipe name')).toHaveValue('')
})

test('searches, filters, deletes and restores', async ({ page }) => {
  await addLoaf(page)
  await addLoaf(page, 'Second loaf')
  await page.goto('./#recipes')
  const search = page.getByLabel('Search recipes')
  await search.fill('second')
  await expect(page.getByText('1 recipe', { exact: true })).toBeVisible()
  await page.locator('.rc').click()
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText('No recipes match')).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('heading', { name: 'Second loaf', level: 1 })).toBeVisible()
  await page.getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('button', { name: 'Recently deleted (1)' }).click()
  await page.getByRole('button', { name: 'Restore Second loaf' }).click()
  await page.getByRole('button', { name: 'Back to recipes' }).click()
  await page.getByRole('button', { name: 'Clear filters' }).or(page.getByRole('button', { name: 'All', exact: true })).first().click()
  await search.fill('')
  await page.getByRole('button', { name: 'Filters' }).click()
  await page.getByLabel('Hydration').selectOption('low')
  await expect(page.getByText('0 recipes', { exact: true })).toBeVisible()
})

test('backs up a photo recipe to a file and restores it', async ({ page, isMobile }) => {
  await addLoaf(page)
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 2400; canvas.height = 1200
    canvas.getContext('2d')!.fillRect(0, 0, 900, 900)
    return canvas.toDataURL('image/png').split(',')[1]!
  })
  await page.locator('#photo').setInputFiles({ name: 'loaf.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await expect(page.getByText('Your photo')).toBeVisible()
  await page.locator('#photo').setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('nope') })
  await expect(page.getByText('This photo could not be opened')).toBeVisible()

  if (isMobile) await page.evaluate(() => { Object.defineProperty(navigator, 'canShare', { value: () => false }) })
  await page.evaluate(() => { location.hash = 'about' })
  const wait = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save backup file' }).click()
  const buffer = readFileSync(await (await wait).path())
  await page.goto('./#recipes')
  await page.locator('.rc').click()
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText('Your library is empty')).toBeVisible()

  await page.goto('./#about')
  const restore = page.locator('#restore')
  await restore.setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: buffer.subarray(0, -30) })
  await expect(page.getByText('damaged or is not a Crumbs backup')).toBeVisible()
  await restore.setInputFiles({ name: 'ok.json', mimeType: 'application/json', buffer })
  await page.getByRole('button', { name: 'Replace library' }).click()
  await page.locator('.rc').click()
  const image = page.locator('.top img')
  await expect(image).toBeVisible()
  expect(await image.evaluate((el: HTMLImageElement) => el.decode().then(() => el.naturalWidth))).toBe(1600)
  await page.goto('./#about')
  await expect(page.getByText('Before a restore')).toBeVisible()
})

test('fits every screen, with touch-sized controls', async ({ page }) => {
  await addLoaf(page, 'Averyveryverylongrecipenamewithoutanyspaces and more')
  await expect(page.locator('nav a:visible')).toHaveCount(await page.evaluate(() => innerWidth) < 600 ? 5 : 7)
  const detail = page.url().split('#')[1]!
  for (const route of ['home', 'recipes', 'starters', 'planner', 'activity', 'about', 'add-recipe', 'import-text', 'import-photo', 'import-pdf', 'import-ai', 'import-review', 'new-recipe', 'new-starter', 'notices', 'sync', 'profile', 'ingredients', 'new-ingredient', 'kitchen', 'new-equipment', 'new-plan', detail, detail.replace('recipe', 'new-plan'), detail.replace('recipe', 'ask'), detail.replace('recipe', 'edit'), detail.replace('recipe', 'scale')]) {
    await page.goto(`./#${route}`)
    await expect(page.locator('main h1').first()).toBeVisible()
    const { wide, small } = await page.evaluate(() => ({
      wide: document.documentElement.scrollWidth - innerWidth,
      small: [...document.querySelectorAll('main button, main .btn, nav a')].filter(el => {
        const box = el.getBoundingClientRect()
        return box.height > 0 && box.height < 43.5
      }).map(el => el.textContent),
    }))
    expect(wide, route).toBeLessThanOrEqual(0)
    expect(small, route).toEqual([])
  }
})
