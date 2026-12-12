import { defineConfig, devices } from '@playwright/test';

// Config for the manual-flow walkthrough of #2891 (instructions modal).
// Uses the system Chrome and writes screenshots to $WALKTHROUGH_SHOTS
// (default /tmp/brn-walkthrough/2891). The walkthrough is excluded from the
// visual suite (see testIgnore in playwright.config.ts).
export default defineConfig({
  testDir: './e2e',
  // Only the walkthrough spec: running this config without a file filter
  // must not pick up the visual specs and run them headfully.
  testMatch: ['**/walkthrough.spec.ts'],
  outputDir: './e2e/walkthrough-results',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 300_000,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4200',
    screenshot: 'off',
    trace: 'off',
    video: 'off',
  },
  projects: [
    {
      name: 'walkthrough',
      use: {
        ...devices['Desktop Chrome'],
        channel: 'chrome',
        // Headed on purpose: the walkthrough is meant to run in real Chrome,
        // and the audio pipeline (AudioContext / speechSynthesis) behaves
        // closer to a real browser with a window.
        headless: false,
        viewport: { width: 1280, height: 720 },
      },
    },
  ],
  webServer: {
    command: 'npx vite --port 4200',
    port: 4200,
    timeout: 180_000,
    reuseExistingServer: !process.env.CI,
  },
});