import { defineConfig, devices } from '@playwright/test'

const local = process.env.CHROME_PATH ? { launchOptions: { executablePath: process.env.CHROME_PATH } } : {}
const chrome = { ...local, browserName: 'chromium' as const }
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45_000,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 1,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: { baseURL: 'http://localhost:4173/crumbs/', locale: 'en-AU' },
  webServer: { command: 'npm run preview', url: 'http://localhost:4173/crumbs/', reuseExistingServer: !process.env.CI },
  projects: [
    { name: 'phone-chrome', use: { ...devices['Pixel 7'], ...chrome } },
    { name: 'tablet-chrome', use: { ...chrome, viewport: { width: 820, height: 1180 } } },
    { name: 'desktop-chrome', use: { ...chrome, viewport: { width: 1440, height: 900 } } },
    // The Safari engine. Needs `npx playwright install webkit`.
    ...(process.env.WEBKIT ? [{ name: 'iphone-safari', use: { ...devices['iPhone 14 Pro Max'] } }] : []),
  ],
})
