import { defineConfig, devices } from "@playwright/test";
import { E2E_BASE_URL } from "./tests/support/e2e-constants";

// Deterministic desktop-first config per Stage A characterisation requirements:
// fixed viewport/DPR, fixed locale/timezone, animations disabled globally
// (see tests/support/fixtures.ts), no parallel-shard flakiness from retries
// in CI. globalSetup boots a disposable local Supabase stack, seeds
// deterministic fixtures, builds+starts the app against that stack, and
// logs in once via the real magic-link flow — every spec starts already
// authenticated as the fixture owner (tests/support/.auth/owner.json)
// unless it explicitly opts out (the anonymous share-viewer specs do).
export default defineConfig({
  testDir: "./tests",
  testMatch: ["e2e/**/*.spec.ts", "a11y/**/*.spec.ts", "visual/**/*.spec.ts"],
  timeout: 30_000,
  globalTimeout: 15 * 60_000,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  globalSetup: "./tests/support/playwright-global-setup.ts",
  expect: {
    // Visual diffing is exact by default; individual specs may relax this
    // deliberately (documented inline) for known sub-pixel-sensitive UI.
    toHaveScreenshot: { maxDiffPixelRatio: 0.01 },
  },
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? E2E_BASE_URL,
    storageState: "./tests/support/.auth/owner.json",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    locale: "en-AU",
    timezoneId: "Australia/Sydney",
    colorScheme: "light",
  },
  projects: [
    {
      name: "desktop-chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: 1,
      },
    },
  ],
});
