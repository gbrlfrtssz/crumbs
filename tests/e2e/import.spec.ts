import { expect, test, type Page } from '@playwright/test'
import { SOURDOUGH, US } from '../sources'

let problems: string[] = []
test.beforeEach(async ({ page }) => {
  problems = []
  page.on('pageerror', error => problems.push(error.message))
  page.on('console', message => { if (message.type() === 'error') problems.push(message.text()) })
  await page.goto('./#add-recipe')
  await expect(page.getByRole('heading', { name: 'Add a recipe' })).toBeVisible()
})
test.afterEach(() => expect(problems).toEqual([]))

async function paste(page: Page, text: string) {
  await page.getByLabel('Recipe text').fill(text)
  await page.getByRole('button', { name: 'Read recipe' }).click()
  await expect(page.getByRole('heading', { name: 'Check the recipe' })).toBeVisible()
}

/** A small, valid PDF with real text, one line per entry. */
function pdfOf(lines: string[]) {
  const stream = `BT /F1 12 Tf 50 780 Td 16 TL ${lines.map(line => `(${line.replace(/[()\\]/g, '\\$&')}) Tj T*`).join(' ')} ET`
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
  let body = '%PDF-1.4\n'
  const offsets = objects.map((object, index) => { const at = body.length; body += `${index + 1} 0 obj\n${object}\nendobj\n`; return at })
  const table = body.length
  body += `xref\n0 6\n0000000000 65535 f \n${offsets.map(at => `${String(at).padStart(10, '0')} 00000 n \n`).join('')}trailer << /Size 6 /Root 1 0 R >>\nstartxref\n${table}\n%%EOF`
  return Buffer.from(body, 'latin1')
}

test('imports pasted text with mistakes, without a total time', async ({ page }) => {
  await page.getByRole('link', { name: 'Paste text' }).click()
  await paste(page, US)
  await expect(page.getByText('Honey is not in the ingredients')).toBeVisible()
  await expect(page.getByLabel('Hours')).toHaveValue('')
  await page.getByLabel('Grams of fine salt').fill('9')
  await page.getByLabel('Cups and spoons in this recipe').selectOption('au')
  await expect(page.getByLabel('Grams of bread flour')).toHaveValue('446')
  await expect(page.getByLabel('Grams of fine salt')).toHaveValue('9')
  await page.getByRole('button', { name: 'Save to library' }).click()
  await expect(page.getByRole('alert')).toContainText('Rolled oats')

  await page.waitForTimeout(200)
  await page.reload()
  await expect(page.getByLabel('Grams of fine salt')).toHaveValue('9')
  await page.getByRole('button', { name: 'Use Rolled oats, for the top as needed' }).click()
  await expect(page.getByText('Hydration does not match')).toBeVisible()
  await page.getByRole('button', { name: 'Save to library' }).click()
  await expect(page.getByRole('heading', { name: 'Honey Oat Sandwich Loaf', level: 1 })).toBeVisible()
  await expect(page.getByLabel('Technical summary')).toContainText('Not setTotal time')
  await expect(page.getByRole('cell', { name: 'As needed' })).toBeVisible()
  await page.getByText('Where it came from').click()
  await expect(page.locator('.verbatim')).toHaveText(US)
  await page.goto('./#import-review')
  await expect(page.getByText('Nothing to review')).toBeVisible()
})

test('keeps parts and as-needed amounts through the editor', async ({ page }) => {
  await page.getByRole('link', { name: 'Paste text' }).click()
  await paste(page, SOURDOUGH)
  await page.getByRole('button', { name: 'Save to library' }).click()
  await expect(page.getByRole('cell', { name: 'For the crust' })).toBeVisible()
  await page.getByRole('link', { name: 'Edit' }).click()
  await page.getByLabel('Part of the recipe').nth(1).fill('Topping')
  await page.getByLabel('Grams for ingredient 6').fill('')
  await page.getByLabel('As needed, without a weight').check()
  await page.getByRole('button', { name: 'Save new version' }).click()
  await expect(page.getByRole('cell', { name: 'Topping' })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'As needed' })).toBeVisible()
  await page.getByRole('button', { name: 'View version 1' }).click()
  await expect(page.getByRole('cell', { name: 'For the crust' })).toBeVisible()
})

test('labels an AI draft and offers the Reader', async ({ page }) => {
  await page.getByRole('link', { name: 'Create with AI' }).click()
  await expect(page.getByRole('link', { name: 'Open Crumbs Reader' })).toHaveAttribute('href', /^https:\/\/claude\.ai\/artifact\/\w+#create$/)
  await paste(page, `[Crumbs Reader: AI draft]\n${SOURDOUGH}`)
  await page.getByRole('button', { name: 'Save to library' }).click()
  await expect(page.locator('.top').getByText('AI draft, not tested')).toBeVisible()
})

test('reads a PDF offline and explains a scan', async ({ page, context, browserName }) => {
  if (browserName !== 'webkit') {
    await page.evaluate(() => navigator.serviceWorker.ready)
    await page.reload()
    await context.setOffline(true)
  }
  await page.getByRole('link', { name: 'PDF file' }).click()
  const input = page.locator('#pdf')
  await input.setInputFiles({ name: 'scan.pdf', mimeType: 'application/pdf', buffer: pdfOf([' ']) })
  await expect(page.getByRole('alert')).toContainText('scan with no text')
  await input.setInputFiles({ name: 'broken.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a pdf at all') })
  await expect(page.getByRole('alert')).toContainText('could not be opened as a PDF')
  await input.setInputFiles({ name: 'loaf.pdf', mimeType: 'application/pdf', buffer: pdfOf(['PDF Loaf', 'Ingredients', '500 g bread flour', '350 g water', 'Method', '1. Mix and bake.']) })
  await expect(page.getByLabel('Recipe text')).toHaveValue(/350 g water/)
  await page.getByRole('button', { name: 'Read recipe' }).click()
  await expect(page.getByLabel('Recipe name')).toHaveValue('PDF Loaf')
  await expect(page.getByText('70.0%')).toBeVisible()
  await context.setOffline(false)
})
