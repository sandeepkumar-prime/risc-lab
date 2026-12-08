import { defineConfig, devices } from '@playwright/test';

/**
 * Black-box acceptance suite. It talks to the app only through the browser
 * (roles, labels, visible copy, URLs and the documented localStorage keys),
 * so the same specs verify the Angular original and any re-implementation.
 *
 *   npm run test:e2e                              # starts `ng serve` on :4317
 *   BASE_URL=http://127.0.0.1:5317 npm run test:e2e   # any already-running build
 */
const externalBaseUrl = process.env['BASE_URL'];
const baseURL = externalBaseUrl || 'http://127.0.0.1:4317';

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 1 : 0,
  workers: process.env['CI'] ? 2 : undefined,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    locale: 'en-US',
    timezoneId: 'UTC',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    acceptDownloads: true,
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } }, testIgnore: /mobile\.spec\.ts/ },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testMatch: /mobile\.spec\.ts/ },
  ],
  webServer: externalBaseUrl
    ? undefined
    : {
        command: 'npx ng serve --host 127.0.0.1 --port 4317',
        url: baseURL,
        reuseExistingServer: true,
        timeout: 180_000,
      },
});
