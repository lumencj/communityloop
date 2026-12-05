import { defineConfig, devices } from '@playwright/test';

const PORT = 5174; // separate from the dev port so tests don't clash with `npm start`

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  reporter: [['list']],
  use: { baseURL: `http://127.0.0.1:${PORT}`, viewport: { width: 1360, height: 1000 } },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1360, height: 1000 } } }],
  webServer: {
    command: 'node scripts/build.mjs && node server.mjs',
    url: `http://127.0.0.1:${PORT}/api/status`,
    reuseExistingServer: false,
    // AI stays off in tests, so results don't depend on an API key or the network.
    env: { PORT: String(PORT), HOST: '127.0.0.1', ANTHROPIC_API_KEY: '' },
  },
});
