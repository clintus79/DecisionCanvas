import { test, expect } from "../support/fixtures";
import { readE2EContext } from "../support/playwright-global-setup";

// Covers the critical journey from the product spec's protected-behaviour
// list (§1.2): dashboard -> create client/project/page -> edit canvas ->
// share link -> vault archive/restore -> template clone. Runs already
// authenticated as the fixture owner (see playwright.config.ts's
// storageState, set up by tests/support/playwright-global-setup.ts via a
// real magic-link login).

test.describe.configure({ mode: "serial" });

const newClientName = `E2E Client ${Date.now()}`;
const newProjectName = "E2E Project";
const newPageName = "E2E Page";

test("dashboard shows the fixture client", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page.locator("main").getByText("Acme Corp")).toBeVisible();
});

test("create a new client, project, and blank page", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByRole("link", { name: "+ New client" }).click();
  await page.getByPlaceholder("Client name").fill(newClientName);
  await page.getByRole("button", { name: "Create client" }).click();

  // createClientOnly redirects to the new client's edit page.
  await page.waitForURL(/\/clients\/.+\/edit/);
  await page.goto(`/projects/new`);
  await page.getByPlaceholder("Project name").fill(newProjectName);
  await page.getByRole("button", { name: "New project" }).click();

  await page.waitForURL(/\/projects\/.+\/setup/);
  await page.getByPlaceholder("New page title").fill(newPageName);
  await page.getByRole("button", { name: "New page" }).click();

  await page.waitForURL(/\/pages\/.+/);
  await expect(page.getByRole("link", { name: newPageName })).toBeVisible();
});

test("edit the canvas: set a zone's placement decision", async ({ page }) => {
  const ctx = readE2EContext();
  await page.goto(`/pages/${ctx.fixtures.homepageId}`);

  const trustZoneSelect = page
    .locator("section, div", { hasText: "Trust signals" })
    .locator("select")
    .first();
  await trustZoneSelect.selectOption({ label: "Above the fold" });
  await expect(page.getByText(/Saved/)).toBeVisible({ timeout: 10_000 });
});

test("enable sharing and the anonymous share link renders the canvas read-only", async ({
  page,
  browser,
}) => {
  const ctx = readE2EContext();
  await page.goto(`/pages/${ctx.fixtures.homepageId}`);

  await page.getByTitle("Share").click();
  const shareCheckbox = page.getByLabel("Sharing enabled");
  if (!(await shareCheckbox.isChecked())) {
    await shareCheckbox.check();
  }

  const shareUrlText = await page
    .locator("div", { hasText: /\/view\// })
    .last()
    .innerText();
  const shareUrl = shareUrlText.trim();
  expect(shareUrl).toContain("/view/");

  // Fresh, fully unauthenticated context — no storageState from the owner.
  const viewerContext = await browser.newContext();
  const viewerPage = await viewerContext.newPage();
  await viewerPage.goto(shareUrl);

  await expect(viewerPage.getByText("Trust signals", { exact: true })).toBeVisible({ timeout: 15_000 });
  // Read-only viewer must not expose editing chrome.
  await expect(viewerPage.getByTitle("Edit mode")).toHaveCount(0);
  await expect(viewerPage.getByTitle("Comments")).toHaveCount(0);

  await viewerContext.close();
});

test("archive the new page and restore it from the vault", async ({ page }) => {
  await page.goto("/dashboard");
  // The nav tree starts fully collapsed on /dashboard (no active page to
  // auto-expand towards), so the client and project rows need an explicit
  // click to open before the page row underneath them is even in the DOM.
  const aside = page.locator("aside");
  await aside.getByText("Acme Corp", { exact: true }).click();
  await aside.getByText(newProjectName, { exact: true }).click();

  const pageRow = page.locator("div.group", { hasText: newPageName });
  await pageRow.locator("button").last().click();
  await pageRow.getByText("Archive", { exact: true }).click();

  await expect(page.locator("div.group", { hasText: newPageName })).toHaveCount(0);

  await page.goto("/vault");
  const vaultRow = page.locator("li", { hasText: newPageName });
  await expect(vaultRow).toBeVisible();
  await vaultRow.getByRole("button", { name: "Restore" }).click();
  await expect(page.locator("li", { hasText: newPageName })).toHaveCount(0);
});

// Stage B, Slice 1: renameClient() now routes through the governed
// rename_client_governed() database function instead of a direct .update()
// (see src/lib/governance/clients.ts) - same form, same input, same
// button, same redirect-free in-place update. This proves the UI is
// unaffected end to end through real auth/RLS, not just at the RLS-suite
// level.
test("rename a client through the governed mutation - same UI, name updates", async ({ page }) => {
  const ctx = readE2EContext();
  const newName = `Acme Corp Renamed ${Date.now()}`;

  await page.goto(`/clients/${ctx.fixtures.clientId}/edit`);
  await expect(page.getByRole("heading", { name: "Acme Corp" })).toBeVisible();

  const nameInput = page.locator('input[name="name"]');
  await expect(nameInput).toHaveValue("Acme Corp");
  await nameInput.fill(newName);
  await page.getByRole("button", { name: "Save name" }).click();

  await expect(page.getByRole("heading", { name: newName })).toBeVisible();
  await expect(page.locator('input[name="name"]')).toHaveValue(newName);

  // Restore the original name so this test is repeatable and doesn't
  // affect any other test's assumptions about the fixture client's name.
  await page.locator('input[name="name"]').fill("Acme Corp");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByRole("heading", { name: "Acme Corp" })).toBeVisible();
});

test("clone a page from the shared template library", async ({ page }) => {
  const ctx = readE2EContext();

  await page.goto("/templates");
  await expect(page.getByRole("link", { name: "Fixture Template" })).toBeVisible();

  await page.goto(`/projects/${ctx.fixtures.projectId}/setup`);
  await page.getByPlaceholder("New page title").fill("Cloned From Template");
  const sourceSelect = page.locator('select[name="source_session_id"]');
  await sourceSelect.selectOption({ label: "Fixture Template" });
  await page.getByRole("button", { name: "New page" }).click();

  await page.waitForURL(/\/pages\/.+/);
  await expect(page.getByText("Core content")).toBeVisible();
});
