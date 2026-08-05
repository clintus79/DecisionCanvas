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

// Stage B, Slice 2: proves the governed archive/restore cascade behaviour
// end to end through the real UI (not just at the RLS/domain level) -
// archiving a client cascades to its project, but restoring the client does
// not cascade-restore that project back out of the vault. Uses its own
// project name (not the shared `projectName` from the previous test, whose
// project - now restored, non-archived - would otherwise also get swept
// into this test's cascade-archive) and scopes every vault assertion to a
// specific `<section>` (Clients vs Projects), since a project's vault row
// meta text includes its owning client's name (see vault/page.tsx) and an
// unscoped `li` locator would match both sections' rows.
test("archiving a client cascades to its project, but restoring the client does not cascade-restore it", async ({
  page,
}) => {
  const cascadeProjectName = `Cascade Test Project ${Date.now()}`;

  await page.goto(`/projects/new?clientId=${clientId}`);
  await page.getByPlaceholder("Project name").fill(cascadeProjectName);
  await page.getByRole("button", { name: "New project" }).click();
  await page.waitForURL(/\/projects\/.+\/setup/);

  await page.goto("/dashboard");
  const aside = page.locator("aside");
  await expect(aside.getByText(clientName, { exact: true })).toBeVisible();

  const clientRow = aside.locator("div.group", { hasText: clientName });
  await clientRow.locator("button").last().click();
  await clientRow.getByText("Archive", { exact: true }).click();

  // The client itself, and its project underneath it, both leave the nav
  // tree in one action.
  await expect(aside.getByText(clientName, { exact: true })).toHaveCount(0);

  await page.goto("/vault");
  const clientsSection = page.locator("section", { hasText: "Clients" });
  const projectsSection = page.locator("section", { hasText: "Projects" });
  await expect(clientsSection.locator("li", { hasText: clientName })).toBeVisible();
  await expect(projectsSection.locator("li", { hasText: cascadeProjectName })).toBeVisible();

  await clientsSection
    .locator("li", { hasText: clientName })
    .getByRole("button", { name: "Restore" })
    .click();
  await expect(clientsSection.locator("li", { hasText: clientName })).toHaveCount(0);

  // The client is back, but its project is still sitting in the vault -
  // restoring the client did not cascade-restore it.
  await expect(projectsSection.locator("li", { hasText: cascadeProjectName })).toBeVisible();
  await page.goto("/dashboard");
  await expect(aside.getByText(clientName, { exact: true })).toBeVisible();
  await aside.getByText(clientName, { exact: true }).click();
  await expect(aside.getByText(cascadeProjectName, { exact: true })).toHaveCount(0);

  // Clean up: restore the project too so this spec leaves nothing archived.
  await page.goto("/vault");
  await page
    .locator("section", { hasText: "Projects" })
    .locator("li", { hasText: cascadeProjectName })
    .getByRole("button", { name: "Restore" })
    .click();
});
