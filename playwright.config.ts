import { defineConfig, devices } from '@playwright/test';

// Runs against the production build (vite preview) so tests see what ships.
export default defineConfig({
  testDir: 'tests/e2e',
  webServer: {
    command: 'npm run preview',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
  },
  use: { baseURL: 'http://localhost:4173' },
  projects: [
    { name: 'desktop-chrome', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile-chrome', use: { ...devices['Pixel 7'], hasTouch: true } },
  ],
});
