import { defineConfig } from '@playwright/test'

/**
 * The real app, bridge, Syncplay and mpv, with a Syncplay server on this computer. Opens film windows.
 * "two apps" measures how far apart the films are, so nothing else may run at the same time (see package.json).
 */
export default defineConfig({
  testDir: 'test/real',
  outputDir: 'test-results/real',
  timeout: 90_000,
  expect: { timeout: 20_000 },
  workers: 3,
  fullyParallel: true,
})
