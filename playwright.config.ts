import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: /src\/.*\/(?:tests|examples)\/.*\.spec\.ts$/,
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    channel: 'chrome',
    headless: true,
  },
});
