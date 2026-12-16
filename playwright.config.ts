import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    ...devices['Desktop Chrome'],
    // The Docker test stack (compose.test.yaml): the server with the app, as on the mini PC.
    baseURL: 'http://localhost:3100',
    // The phone size the screens are designed for (DESIGN.md, Layout).
    viewport: { width: 390, height: 844 },
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium' }],
  globalSetup: './e2e/global-setup.ts',
});
