import { test, expect } from "../support/fixtures";
import { readE2EContext } from "../support/playwright-global-setup";

// Comments panel: create and resolve a comment through the real UI (RLS
// policies for zone_comments are already covered directly in
// tests/rls/policies.test.ts — this exercises the client-side flow).

test("create and resolve a comment on a zone", async ({ page }) => {
  const ctx = readE2EContext();
  await page.goto(`/pages/${ctx.fixtures.homepageId}`);
  await expect(page.getByText("Trust signals", { exact: true })).toBeVisible();

  // The header's drawer-toggle "Comments" button, not the per-zone ones.
  await page.locator("header").getByRole("button", { name: "Comments", exact: true }).click();

  // CommentsPanel renders one `.rounded-lg.border-line-soft.p-3` block per
  // zone — scope to that specific class combo, not just "any ancestor div
  // whose text includes the zone title" (which also matches the whole
  // panel wrapper, since it contains every zone's text).
  const thread = page.locator("div.rounded-lg.border-line-soft.p-3", {
    hasText: "Trust signals",
  });
  const body = `e2e comment ${Date.now()}`;
  await thread.getByPlaceholder("Add a comment...").fill(body);
  await thread.getByRole("button", { name: "Post" }).click();

  const posted = page.locator("li", { hasText: body });
  await expect(posted).toBeVisible();

  await posted.getByRole("button", { name: "Resolve" }).click();
  await expect(posted.getByRole("button", { name: "Unresolve" })).toBeVisible();
});
