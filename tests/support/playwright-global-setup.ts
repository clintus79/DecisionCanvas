// Playwright global setup: boots the disposable local Supabase stack,
// builds deterministic fixtures, starts a dedicated Next.js production
// server against that stack, logs in once via the real magic-link flow
// (reading the email from Mailpit — never a bypass), and saves the
// resulting session as reusable storage state. All e2e/a11y/visual specs
// run already authenticated as the fixture owner unless a spec explicitly
// opts out (the read-only share viewer tests do, since that flow is
// anonymous by design).
//
// Returns a teardown function — Playwright calls it automatically after
// the full run.

import { spawn, execFileSync, type ChildProcess } from "node:child_process";
import { writeFileSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";
import { buildFixtures, type FixtureIds } from "../fixtures/build-fixtures";
import { waitForAuthLink } from "./mailpit";
import { waitForRealtimeReady } from "./realtime-readiness";
import { E2E_PORT, E2E_BASE_URL } from "./e2e-constants";

export { E2E_PORT, E2E_BASE_URL };

// scripts/testing/supabase-test-stack.mjs is a real ESM module (top-level
// `import.meta`); Playwright's CJS-transformed TS loader can't `require()`
// it statically, so it's loaded via dynamic import() at call time instead
// (Node supports importing ESM from CJS this way regardless of caller
// module type). Vitest (tests/rls/policies.test.ts) uses a normal static
// import of the same file — it doesn't have this constraint.
async function loadTestStackModule() {
  return import("../../scripts/testing/supabase-test-stack.mjs");
}

// __dirname (not import.meta.dirname): Playwright's CJS-transformed TS
// loader runs this file as CommonJS, where __dirname is defined but
// import.meta is not.
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const AUTH_FILE = path.join(REPO_ROOT, "tests/support/.auth/owner.json");
const CONTEXT_FILE = path.join(REPO_ROOT, "tests/support/.e2e-context.json");

export interface E2EContext {
  fixtures: FixtureIds;
  baseURL: string;
  mailpitUrl: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
}

function waitForServer(url: string, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const attempt = async () => {
      try {
        const res = await fetch(url);
        if (res.ok || res.status === 307 || res.status === 302) return resolve();
      } catch {
        // not up yet
      }
      if (Date.now() > deadline) return reject(new Error(`Server at ${url} did not become ready in time`));
      setTimeout(attempt, 500);
    };
    attempt();
  });
}

export default async function globalSetup() {
  const { startTestStack, stopTestStack } = await loadTestStackModule();

  // If any step below throws, we must still stop whatever was already
  // started — Playwright only calls the returned teardown function when
  // globalSetup *returns successfully*. A throw here previously leaked the
  // ephemeral Supabase stack's containers/volume and the spawned Next
  // server, which then broke the next run with stale data / "port already
  // in use" errors instead of a clean failure.
  let stack: Awaited<ReturnType<typeof startTestStack>> | undefined;
  let server: ChildProcess | undefined;
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;

  try {
    stack = await startTestStack({ log: console.log });

    const fixtures = await buildFixtures({
      dbUrl: stack.dbUrl,
      apiUrl: stack.apiUrl,
      anonKey: stack.anonKey,
      serviceRoleKey: stack.serviceRoleKey,
    });

    console.log("[e2e setup] verifying Realtime is actually delivering Postgres Changes before starting any spec...");
    await waitForRealtimeReady({
      apiUrl: stack.apiUrl,
      anonKey: stack.anonKey,
      dbUrl: stack.dbUrl,
      shareToken: fixtures.homepageShareToken,
      zoneId: fixtures.trustZoneId,
      log: console.log,
    });

    const buildEnv = {
      ...process.env,
      NEXT_PUBLIC_SUPABASE_URL: stack.apiUrl,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: stack.anonKey,
      PORT: String(E2E_PORT),
    };

    console.log("[e2e setup] building the app against the ephemeral stack...");
    execFileSync("npx", ["next", "build"], { cwd: REPO_ROOT, env: buildEnv, stdio: "inherit" });

    console.log("[e2e setup] starting the app server...");
    server = spawn("npx", ["next", "start", "-p", String(E2E_PORT)], {
      cwd: REPO_ROOT,
      env: buildEnv,
      stdio: "inherit",
    });

    await waitForServer(`${E2E_BASE_URL}/login`, 60_000);

    console.log("[e2e setup] logging in via the real magic-link flow...");
    browser = await chromium.launch();
    const context = await browser.newContext();
    const page = await context.newPage();

    await page.goto(`${E2E_BASE_URL}/login`);
    await page.getByPlaceholder(/you@neurodesign\.consulting/i).fill(fixtures.ownerEmail);
    await page.getByRole("button", { name: /send sign-in link/i }).click();
    await page.getByText(/check your inbox/i).waitFor();

    const authLink = await waitForAuthLink(stack.mailpitUrl ?? "", fixtures.ownerEmail);
    await page.goto(authLink);
    await page.waitForURL(/\/dashboard/, { timeout: 15_000 });

    mkdirSync(path.dirname(AUTH_FILE), { recursive: true });
    await context.storageState({ path: AUTH_FILE });
    await browser.close();
    browser = undefined;

    const e2eContext: E2EContext = {
      fixtures,
      baseURL: E2E_BASE_URL,
      mailpitUrl: stack.mailpitUrl ?? "",
      supabaseUrl: stack.apiUrl,
      supabaseAnonKey: stack.anonKey,
    };
    writeFileSync(CONTEXT_FILE, JSON.stringify(e2eContext, null, 2));

    console.log("[e2e setup] ready.");
  } catch (err) {
    console.error("[e2e setup] failed — cleaning up before exiting:", err);
    await browser?.close().catch(() => {});
    server?.kill();
    if (stack) stopTestStack({ log: console.log });
    throw err;
  }

  return async () => {
    console.log("[e2e teardown] stopping app server and Supabase stack...");
    server?.kill();
    stopTestStack({ log: console.log });
  };
}

export function readE2EContext(): E2EContext {
  return JSON.parse(readFileSync(CONTEXT_FILE, "utf8"));
}
