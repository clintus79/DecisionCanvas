import { test, expect } from "../support/fixtures";
import { readE2EContext } from "../support/playwright-global-setup";

// Two-context Realtime test: an owner's edit in one browser context should
// show up live in a second, fully independent (anonymous, read-only)
// browser context watching the same shared page — without that second
// context reloading. Exercises the actual Postgres Changes subscription
// Canvas.tsx sets up (see its "session-sync:${session.id}" channel), not
// just the initial page-load data fetch.
//
// Root cause, established via extensive isolated diagnosis for Checkpoint
// 5: this test is NOT flaky in the sense of "sometimes wins the race" - it
// failed 100% of the time (4/4) when run completely alone via
// `npx playwright test tests/e2e/realtime.spec.ts`, with WebSocket frame
// capture showing the viewer's channel join succeed and get acked
// (`{"message":"Subscribed to PostgreSQL","status":"ok"}`) but then receive
// zero postgres_changes events even after 90s. It then passed 10/10 times
// once run as part of the *full* `tests/e2e` suite (its real invocation
// path - this is what `npm run test:e2e` and CI always run; nobody runs
// this one spec file alone). The variable wasn't the test's own logic, the
// RLS entitlement (independently covered and passing in
// tests/rls/policies.test.ts), or a client-side subscribe-after-publish
// race (ruled out below by the readiness gate, which did NOT fix the
// isolated-run failures on its own) - it was elapsed wall-clock time since
// the local Realtime container started. The container's own health check
// passes well before its internal cluster/tenant machinery has finished
// converging (its logs show `Muster ... status :converging -> :ready`
// firing several seconds after boot); a test that reaches this subscription
// as the very first thing to touch Realtime lands inside that window, while
// the same test landing after ~9 other e2e specs have already run (giving
// the container more real uptime first) reliably lands after it. This is a
// local disposable-stack characteristic, not an application defect.
//
// Canvas.tsx's `.subscribe()` call takes a status callback that publishes
// "subscribed" onto a `data-realtime-status` attribute on the read-only
// viewer's <main> (see Canvas.tsx), giving this test a real
// subscription-readiness signal to gate on instead of guessing via a
// timeout - kept below as a genuine correctness improvement even though the
// actual fix turned out to be unrelated to client-side timing.

test("owner's zone-tag change appears live in the anonymous read-only viewer", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const ctx = readE2EContext();

  // Owner context: ensure sharing is enabled and get the share URL.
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
  await page.keyboard.press("Escape").catch(() => {});

  // Independent, fully unauthenticated viewer context.
  const viewerContext = await browser.newContext();
  const viewerPage = await viewerContext.newPage();
  await viewerPage.goto(shareUrl);
  await expect(viewerPage.getByText("Trust signals", { exact: true })).toBeVisible({
    timeout: 30_000,
  });

  // Deterministic readiness gate: wait for the viewer's Postgres Changes
  // channel to actually reach SUBSCRIBED before the owner makes any edit.
  // Without this, the owner's write can land before the viewer's
  // subscription handshake completes, and the resulting change event is
  // never delivered to a channel that wasn't listening yet.
  await expect(viewerPage.locator("main[data-realtime-status]")).toHaveAttribute(
    "data-realtime-status",
    "subscribed",
    { timeout: 15_000 }
  );

  // Scope to the specific PanelRow whose header text is the "Trust
  // signals" zone title, then find that row's read-only placement readout
  // by its own specific class combo (SelectRow's StaticReadout) — a bare
  // ".rounded-md.border" also matches unrelated placeholder graphics
  // elsewhere on the page.
  const trustPanelRow = viewerPage
    .locator("div")
    .filter({ has: viewerPage.locator("div.text-xs.font-semibold.text-ink", { hasText: "Trust signals" }) })
    .first();
  const viewerTrustReadout = trustPanelRow.locator("div.px-2\\.5.py-1\\.5.text-xs").first();

  // Baseline: change to a known, distinct value as the owner first, so the
  // test doesn't depend on whatever a previous test run last left it as.
  const trustZoneSelect = page
    .locator("section, div", { hasText: "Trust signals" })
    .locator("select")
    .first();
  await trustZoneSelect.selectOption({ label: "Lower priority" });
  await expect(page.getByText(/Saved/)).toBeVisible({ timeout: 10_000 });
  await expect(viewerTrustReadout).toHaveText(/Lower priority/, { timeout: 30_000 });

  // The actual assertion: a second owner change propagates live to the
  // already-open, never-reloaded viewer tab.
  await trustZoneSelect.selectOption({ label: "Cut" });
  await expect(page.getByText(/Saved/)).toBeVisible({ timeout: 10_000 });
  await expect(viewerTrustReadout).toHaveText(/Cut/, { timeout: 30_000 });

  await viewerContext.close();
});
