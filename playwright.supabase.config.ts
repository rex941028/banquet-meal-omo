import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.SUPABASE_E2E_PORT ?? 3101);

export default defineConfig({
  testDir: 'tests/e2e-supabase',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'on-first-retry',
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {},
  },
  projects: [{ name: 'mobile-supabase', use: { ...devices['Pixel 7'], viewport: { width: 375, height: 800 } } }],
  webServer: {
    command: `npm run start -- -p ${PORT}`,
    port: PORT,
    reuseExistingServer: !process.env.CI,
    env: { DATA_MODE: 'supabase' },
  },
});
