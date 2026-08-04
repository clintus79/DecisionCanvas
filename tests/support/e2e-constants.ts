// Kept in its own file (no other imports) so playwright.config.ts can read
// it at config-load time without transitively pulling in
// scripts/testing/supabase-test-stack.mjs, which is a real ESM module
// (top-level `import.meta`) that Playwright's CJS-transformed TS config
// loader cannot `require()` statically. See playwright-global-setup.ts,
// which loads that module via a dynamic `import()` instead.
export const E2E_PORT = 3100;
// "localhost", not "127.0.0.1": Next.js's own redirect from
// /auth/callback normalizes the origin to "localhost" regardless of which
// host the request came in on, which orphans session cookies set for
// "127.0.0.1" (different host = different cookie jar, even same
// machine/port). Using "localhost" everywhere in the e2e flow (initial
// navigation, GoTrue's site_url/redirect allow-list) keeps the host
// consistent end-to-end so cookies actually carry through to /dashboard.
export const E2E_BASE_URL = `http://localhost:${E2E_PORT}`;
