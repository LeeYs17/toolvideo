import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: process.env.PHASE3A_WEB_URL ?? 'http://127.0.0.1:3100',
    browserName: 'chromium',
    headless: true,
    viewport: { width: 1440, height: 1000 },
    launchOptions: {
      executablePath: process.env.PHASE3A_BROWSER_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    },
  },
  reporter: [['list']],
});
