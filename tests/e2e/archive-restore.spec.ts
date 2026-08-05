import { test, expect } from "../support/fixtures";

// Client and project archive/restore, extending the page archive/restore
// coverage already in critical-journey.spec.ts. Uses its own freshly
// created client/project (rather than the shared fixture data) so this
// spec can't interfere with other e2e files' assumptions about "Acme
// Corp" / "Website Redesign".

test.describe.configure({ mode: "serial" });

const clientName = `Archive Test Client ${Date.now()}`;
const projectName = "Archive Test Project";
let clientId = "";

test("archive a client and restore it from the vault", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByRole("link", { name: "+ New client" }).click();
  await page.getByPlaceholder("Client name").fill(clientName);
  await page.getByRole("button", { name: "Create client" }).click();
  await page.waitForURL(/\/clients\/.+\/edit/);
  clientId = page.url().match(/\/clients\/([^/]+)\/edit/)?.[1] ?? "";
  expect(clientId).not.toBe("");

  await page.goto("/dashboard");
  const aside = page.locator("aside");
  await expect(aside.getByText(clientName, { exact: true })).toBeVisible();

  const clientRow = aside.locator("div.group", { hasText: clientName });
  await clientRow.locator("button").last().click();
  await clientRow.getByText("Archive", { exact: true }).click();

  await expect(aside.getByText(clientName, { exact: true })).toHaveCount(0);

  await page.goto("/vault");
  const vaultRow = page.locator("li", { hasText: clientName });
  await expect(vaultRow).toBeVisible();
  await vaultRow.getByRole("button", { name: "Restore" }).click();
  await expect(page.locator("li", { hasText: clientName })).toHaveCount(0);

  await page.goto("/dashboard");
  await expect(page.locator("main").getByText(clientName)).toBeVisible();
});

test("archive a project and restore it from the vault", async ({ page }) => {
  await page.goto(`/projects/new?clientId=${clientId}`);
  await page.getByPlaceholder("Project name").fill(projectName);
  await page.getByRole("button", { name: "New project" }).click();
  await page.waitForURL(/\/projects\/.+\/setup/);

  await page.goto("/dashboard");
  const aside = page.locator("aside");
  await aside.getByText(clientName, { exact: true }).click();
  await expect(aside.getByText(projectName, { exact: true })).toBeVisible();

  const projectRow = aside.locator("div.group", { hasText: projectName });
  await projectRow.locator("button").last().click();
  await projectRow.getByText("Archive", { exact: true }).click();

  await expect(aside.getByText(projectName, { exact: true })).toHaveCount(0);

  await page.goto("/vault");
  const vaultRow = page.locator("li", { hasText: projectName });
  await expect(vaultRow).toBeVisible();
  await vaultRow.getByRole("button", { name: "Restore" }).click();
  await expect(page.locator("li", { hasText: projectName })).toHaveCount(0);
});
