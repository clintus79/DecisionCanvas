import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "../support/fixtures";
import { readE2EContext } from "../support/playwright-global-setup";

// Accessibility smoke checks (Stage A) for the protected screens listed in
// the product spec's repository audit. Not a full WCAG audit — a regression
// gate using axe-core's automated ruleset. Runs authenticated as the
// fixture owner (see playwright.config.ts), except the share viewer, which
// is deliberately anonymous.

test("login page has no automatically detectable accessibility violations", async ({ browser }) => {
  const anonContext = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await anonContext.newPage();
  await page.goto("/login");
  await expect(page.getByRole("button", { name: /send sign-in link/i })).toBeVisible();
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
  await anonContext.close();
});

test("dashboard has no automatically detectable accessibility violations", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page.locator("main").getByText("Acme Corp")).toBeVisible();
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
});

test("canvas page has no automatically detectable accessibility violations", async ({ page }) => {
  const ctx = readE2EContext();
  await page.goto(`/pages/${ctx.fixtures.homepageId}`);
  await expect(page.getByText("Trust signals", { exact: true })).toBeVisible();
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
});

test("vault has no automatically detectable accessibility violations", async ({ page }) => {
  await page.goto("/vault");
  await expect(page.getByRole("heading", { name: "Archive / Vault" })).toBeVisible();
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
});

test("template library has no automatically detectable accessibility violations", async ({
  page,
}) => {
  await page.goto("/templates");
  await expect(page.getByText("Fixture Template")).toBeVisible();
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
});

test("read-only share viewer has no automatically detectable accessibility violations", async ({
  browser,
}) => {
  const ctx = readE2EContext();
  const anonContext = await browser.newContext();
  const page = await anonContext.newPage();
  await page.goto(`/view/${ctx.fixtures.homepageShareToken}`);
  await expect(page.getByText("Trust signals", { exact: true })).toBeVisible({ timeout: 15_000 });
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
  await anonContext.close();
});
