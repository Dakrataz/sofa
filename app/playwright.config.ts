import { defineConfig } from '@playwright/test'

/** The real app with a fake bridge: no internet, no mpv. */
export default defineConfig({
  testDir: 'test/app',
  outputDir: 'test-results',
  timeout: 30_000,
  expect: { timeout: 5_000 },
  workers: 4,
  fullyParallel: true,
})
