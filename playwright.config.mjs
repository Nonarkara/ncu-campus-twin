import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './browser-test',
  testMatch: '**/*.e2e.mjs',
  use: { baseURL: 'http://127.0.0.1:4180', locale: 'en-US', reducedMotion: 'reduce', trace: 'retain-on-failure' },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4180 --strictPort',
    url: 'http://127.0.0.1:4180',
    reuseExistingServer: !process.env.CI,
  },
});
