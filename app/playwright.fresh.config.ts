import { defineConfig } from '@playwright/test'

/** Installs the finished files and removes them again. Only for computers that are thrown away afterwards, see build.yml. */
export default defineConfig({
  testDir: 'test/fresh',
  outputDir: 'test-results',
  timeout: 240_000,
  expect: { timeout: 30_000 },
  workers: 1,
})
