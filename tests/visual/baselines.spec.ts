import { test, expect } from "../support/fixtures";
import { readE2EContext } from "../support/playwright-global-setup";

// Desktop visual regression baselines (Stage A) for the protected screens.
// Determinism: fixed 1440x900 desktop viewport (playwright.config.ts),
// fixed locale/timezone, animations/transitions/caret disabled globally
// (tests/support/fixtures.ts), fixed fonts (next/font self-hosts Inter, no
// network font loading to vary between runs), deterministic fixture data
// (same IDs/content every run). `npx playwright test tests/visual
// --update-snapshots` regenerates baselines after an intentional UI change.

test("dashboard", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page.locator("main").getByText("Acme Corp")).toBeVisible();
  await expect(page).toHaveScreenshot("dashboard.png", { fullPage: true });
});

test("canvas page", async ({ page }) => {
  const ctx = readE2EContext();
  await page.goto(`/pages/${ctx.fixtures.homepageId}`);
  await expect(page.getByText("Trust signals", { exact: true })).toBeVisible();
  await expect(page).toHaveScreenshot("canvas-page.png", { fullPage: true });
});

test("vault", async ({ page }) => {
  await page.goto("/vault");
  await expect(page.getByRole("heading", { name: "Archive / Vault" })).toBeVisible();
  await expect(page).toHaveScreenshot("vault.png", { fullPage: true });
});

test("template library", async ({ page }) => {
  await page.goto("/templates");
  await expect(page.getByText("Fixture Template")).toBeVisible();
  await expect(page).toHaveScreenshot("template-library.png", { fullPage: true });
});

test("read-only share viewer", async ({ browser }) => {
  const ctx = readE2EContext();
  const anonContext = await browser.newContext();
  const page = await anonContext.newPage();
  await page.goto(`/view/${ctx.fixtures.homepageShareToken}`);
  await expect(page.getByText("Trust signals", { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveScreenshot("share-viewer.png", { fullPage: true });
  await anonContext.close();
});

test("login page", async ({ browser }) => {
  const anonContext = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await anonContext.newPage();
  await page.goto("/login");
  await expect(page.getByRole("button", { name: /send sign-in link/i })).toBeVisible();
  await expect(page).toHaveScreenshot("login.png", { fullPage: true });
  await anonContext.close();
});
