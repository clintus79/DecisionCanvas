// Orchestrates a disposable local Supabase stack for automated tests (Vitest
// RLS harness, Playwright e2e). Never touches staging/production and never
// uses production credentials.
//
// As of the Stage A migration reconciliation, supabase/migrations/ contains
// only: four no-op history-marker files (matching production's real tracked
// ledger) and one schema-only baseline migration. That chain applies cleanly
// via the Supabase CLI's normal `supabase start` / `db reset` flow — no
// statement skipping, error suppression, or interleaving needed. (Previously
// this script had to hand-apply migrations one file at a time around a
// profile-bootstrap requirement in a since-archived legacy migration; see
// supabase/migrations-legacy/README.md and docs/migration-runbook.md.)
//
// This script still provides `createBootstrapUser` and `applyFixture`,
// because fixtures like supabase/fixtures/template_seed.sql need a real
// profile row to attach data to, and creating one via the local GoTrue Admin
// API is the same mechanism a real signup uses (the handle_new_user()
// trigger creates the profile). That step is now a separate, explicit stage
// that runs strictly after all migrations have already applied — never
// interleaved with them.

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, copyFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, "..", "..");

const REAL_SUPABASE_DIR = path.join(REPO_ROOT, "supabase");
const WORKDIR = path.join(REPO_ROOT, ".supabase-test");

const PORT_OFFSET = 10000;
// [source port in the real config.toml] -> ephemeral port used by the test stack.
const PORT_MAP = {
  54320: 54320 + PORT_OFFSET, // db shadow
  54321: 54321 + PORT_OFFSET, // api (kong)
  54322: 54322 + PORT_OFFSET, // db
  54323: 54323 + PORT_OFFSET, // studio
  54324: 54324 + PORT_OFFSET, // mailpit web (local email testing)
  54327: 54327 + PORT_OFFSET, // analytics
  54329: 54329 + PORT_OFFSET, // pooler
  8083: 8083 + PORT_OFFSET, // edge runtime inspector
};

const BOOTSTRAP_EMAIL = "qa-bootstrap@neurodesign.consulting";
const TEST_PROJECT_ID = "DecisionCanvasTest";

function run(cmd, args) {
  execFileSync(cmd, args, { cwd: REPO_ROOT, stdio: "inherit", encoding: "utf8" });
}

function runCapture(cmd, args) {
  return execFileSync(cmd, args, { cwd: REPO_ROOT, encoding: "utf8" });
}

function writeEphemeralConfig() {
  let toml = readFileSync(path.join(REAL_SUPABASE_DIR, "config.toml"), "utf8");

  toml = toml.replace(/project_id = ".*"/, `project_id = "${TEST_PROJECT_ID}"`);
  for (const [from, to] of Object.entries(PORT_MAP)) {
    toml = toml.split(String(from)).join(String(to));
  }
  // The real config's default email rate limit (2/hour) is meant to prevent
  // abuse in real usage; it's too low for a test run that sends a couple of
  // magic-link emails through Mailpit. Raised for this ephemeral stack only.
  toml = toml.replace(/email_sent = \d+/, "email_sent = 30");
  // GoTrue only redirects a verified magic link to a URL matching site_url
  // or additional_redirect_urls. The real config only allow-lists port 3000
  // (the normal dev server); the e2e Playwright suite runs its own Next
  // server on port 3100 (must match E2E_PORT in
  // tests/support/e2e-constants.ts — duplicated here rather than imported,
  // since this plain .mjs file is also invoked directly by `node
  // scripts/testing/supabase-test-stack.mjs` without a TS loader) so a real
  // magic-link login there needs that port allow-listed too. Harmless for
  // callers that never touch the browser auth flow (e.g. the RLS harness).
  const E2E_PORT = 3100;
  toml = toml.replace(
    /site_url = ".*"/,
    `site_url = "http://localhost:${E2E_PORT}"`
  );
  toml = toml.replace(
    /additional_redirect_urls = \[.*\]/,
    `additional_redirect_urls = ["http://localhost:${E2E_PORT}", "https://127.0.0.1:3000"]`
  );
  // Migrations and seed run through the normal CLI flow now — nothing needs
  // to be disabled here. (db.seed.sql_paths points at a seed.sql that
  // doesn't exist, which is a harmless no-op warning: fixtures live under
  // supabase/fixtures/ and are applied explicitly via applyFixture(), never
  // automatically during `supabase start`.)

  rmSync(WORKDIR, { recursive: true, force: true });
  const workdirMigrationsDir = path.join(WORKDIR, "supabase", "migrations");
  mkdirSync(workdirMigrationsDir, { recursive: true });
  writeFileSync(path.join(WORKDIR, "supabase", "config.toml"), toml);

  // `--workdir` makes the CLI look for migrations under
  // <workdir>/supabase/migrations/, not the real repo's supabase/migrations/
  // — copy the real (untouched) migration files in so they actually apply.
  const realMigrationsDir = path.join(REAL_SUPABASE_DIR, "migrations");
  for (const file of readdirSync(realMigrationsDir)) {
    if (file.endsWith(".sql")) {
      copyFileSync(path.join(realMigrationsDir, file), path.join(workdirMigrationsDir, file));
    }
  }
}

function statusJson() {
  const out = runCapture("npx", [
    "supabase",
    "status",
    "--workdir",
    WORKDIR,
    "-o",
    "json",
  ]);
  return JSON.parse(out);
}

function forceCleanPreviousRun({ log }) {
  // A prior run that crashed or was killed (rather than exiting cleanly
  // through stopTestStack) can leave this project's containers/volumes
  // running with stale data from that run's fixtures — silently poisoning
  // the next run (e.g. "user already registered" errors) instead of
  // starting from a genuinely empty database. Force-remove by container
  // name/volume name (not `supabase stop`, which depends on a workdir's
  // .temp state that a hard kill may have skipped writing).
  try {
    const containers = runCapture("docker", [
      "ps",
      "-a",
      "--filter",
      `name=${TEST_PROJECT_ID}`,
      "-q",
    ])
      .split("\n")
      .filter(Boolean);
    if (containers.length > 0) {
      log(`[test-stack] removing ${containers.length} leftover container(s) from a previous run...`);
      execFileSync("docker", ["rm", "-f", ...containers], { stdio: "ignore" });
    }
    const volumes = runCapture("docker", ["volume", "ls", "-q"])
      .split("\n")
      .filter((v) => v.toLowerCase().includes(TEST_PROJECT_ID.toLowerCase()));
    if (volumes.length > 0) {
      log(`[test-stack] removing ${volumes.length} leftover volume(s) from a previous run...`);
      execFileSync("docker", ["volume", "rm", ...volumes], { stdio: "ignore" });
    }
  } catch {
    // Docker not running, or nothing to clean up — fine, `supabase start`
    // will surface a clearer error if Docker itself is the problem.
  }
}

export async function startTestStack({ log = console.log } = {}) {
  forceCleanPreviousRun({ log });

  log("[test-stack] writing ephemeral Supabase config...");
  writeEphemeralConfig();

  log("[test-stack] starting ephemeral Supabase stack and applying migrations (this can take a while on first run)...");
  run("npx", ["supabase", "start", "--workdir", WORKDIR]);

  const status = statusJson();
  const dbUrl = status.DB_URL ?? status.db_url;
  const apiUrl = status.API_URL ?? status.api_url;
  const serviceRoleKey =
    status.SERVICE_ROLE_KEY ?? status.service_role_key ?? status.SERVICE_ROLE_key;
  const anonKey = status.ANON_KEY ?? status.anon_key;
  const mailpitUrl =
    status.MAILPIT_URL ?? status.mailpit_url ?? status.INBUCKET_URL ?? status.inbucket_url;

  if (!dbUrl || !apiUrl || !serviceRoleKey) {
    throw new Error(
      `[test-stack] could not read connection info from 'supabase status': ${JSON.stringify(status)}`
    );
  }

  log("[test-stack] stack ready, migrations applied.");
  return { dbUrl, apiUrl, serviceRoleKey, anonKey, mailpitUrl, workdir: WORKDIR };
}

// Creates a real user via the GoTrue Admin API — the same mechanism a real
// signup uses, so handle_new_user() creates the profiles row the normal way.
// Call this strictly after startTestStack() has finished applying every
// migration, never interleaved with migration application.
export async function createBootstrapUser({ apiUrl, serviceRoleKey, email = BOOTSTRAP_EMAIL }) {
  const res = await fetch(`${apiUrl}/auth/v1/admin/users`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
    },
    body: JSON.stringify({
      email,
      email_confirm: true,
      password: crypto.randomUUID(),
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`[test-stack] failed to create bootstrap user (${res.status}): ${body}`);
  }
  return res.json();
}

// Applies a fixture SQL file (e.g. supabase/fixtures/template_seed.sql)
// against the running test stack's database. Fixtures are never part of the
// migration chain — this is a distinct, explicit step that runs after all
// migrations (and, if the fixture needs one, after a bootstrap profile
// exists).
export async function applyFixture(dbUrl, fixturePath) {
  const client = new pg.Client({ connectionString: dbUrl });
  await client.connect();
  try {
    const sql = readFileSync(fixturePath, "utf8");
    await client.query(sql);
  } finally {
    await client.end();
  }
}

export function stopTestStack({ log = console.log } = {}) {
  log("[test-stack] stopping ephemeral Supabase stack and deleting its volumes...");
  run("npx", ["supabase", "stop", "--workdir", WORKDIR, "--no-backup"]);
  rmSync(WORKDIR, { recursive: true, force: true });
}

export function currentStatus() {
  return statusJson();
}

// CLI entrypoint: `node scripts/testing/supabase-test-stack.mjs start|stop`.
if (path.resolve(process.argv[1] ?? "") === path.resolve(fileURLToPath(import.meta.url))) {
  const command = process.argv[2];
  if (command === "start") {
    const info = await startTestStack();
    console.log(JSON.stringify(info, null, 2));
  } else if (command === "stop") {
    stopTestStack();
  } else {
    console.error("Usage: supabase-test-stack.mjs <start|stop>");
    process.exitCode = 1;
  }
}
