import { defineConfig, devices } from '@playwright/test';

// Runs against the production build (vite preview) so tests see what ships.
export default defineConfig({
  testDir: 'tests/e2e',
  webServer: {
    // Build first so e2e never runs against a stale dist/.
    command: 'npm run build && npm run preview',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
  use: { baseURL: 'http://localhost:4173' },
  projects: [
    { name: 'desktop-chrome', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile-chrome', use: { ...devices['Pixel 7'], hasTouch: true } },
  ],
});
