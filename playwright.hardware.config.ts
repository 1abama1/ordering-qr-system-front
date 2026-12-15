import { defineConfig } from '@playwright/test';
import base, { webServer } from './playwright.config';

export default defineConfig({
  ...base,
  testMatch: ['hardware.real.spec.ts', 'real.spec.ts'],
  timeout: 90000,
  use: { ...base.use, screenshot: 'off', trace: 'off', video: 'off' },
  webServer: {
    ...webServer,
    command: `${webServer.command} --host 127.0.0.1`,
    reuseExistingServer: false,
  },
});
