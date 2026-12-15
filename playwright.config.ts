import { defineConfig } from '@playwright/test';

const port = process.env.PLAYWRIGHT_PORT ?? '5173';
const baseURL = `http://localhost:${port}`;
export const webServer = {
  command: `npm run dev -- --port ${Number(port)}`,
  url: baseURL,
  reuseExistingServer: !process.env.CI,
  timeout: 30000,
};
export default defineConfig({
  testDir: './tests/e2e',
  testMatch: ['ui.spec.ts', 'hardware.spec.ts'],
  fullyParallel: false,
  workers: 1,
  timeout: 30000,
  reporter: [['list']],
  use: {
    baseURL,
    browserName: 'chromium',
    channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome',
    trace: 'off',
    screenshot: 'only-on-failure',
  },
  webServer,
});
