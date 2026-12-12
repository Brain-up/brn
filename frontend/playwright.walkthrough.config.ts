import { defineConfig, devices } from '@playwright/test';

// Throwaway config for the manual-flow walkthrough of #2891 (instructions modal).
// Uses the system Chrome and writes screenshots to /tmp/brn-walkthrough/2891/.
// Not part of the PR — safe to delete.
export default defineConfig({
  testDir: './e2e',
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
    reuseExistingServer: false,
  },
});