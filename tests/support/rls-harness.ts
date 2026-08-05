// Simulates a Postgres/PostgREST caller (owner, other staff, anonymous
// viewer, or fully unauthenticated) directly over a Postgres connection, the
// same way Supabase's own RLS test suites do: `auth.uid()` reads from the
// `request.jwt.claims` GUC, which is what PostgREST sets from a verified
// JWT before running a query as the `anon` or `authenticated` Postgres
// role. Setting that GUC directly and switching role lets us exercise the
// exact same RLS policies without needing a real HTTP/PostgREST round trip
// per test case.
//
// Every call runs inside BEGIN ... ROLLBACK, so fixture data is never
// mutated by a test even when the test performs a write that RLS allows.

import pg from "pg";

// Note: an anonymous *viewer* (someone who called supabase-js's
// signInAnonymously()) is still a real, signed-in Supabase Auth session —
// their JWT `role` claim is "authenticated", same Postgres role as staff,
// just a user id with no profiles row and (usually) no session_viewer_grants
// row. Only a request made with no session at all — the bare public anon
// key — runs as the "anon" Postgres role with auth.uid() = null. That's
// what distinguishes "unauthenticated" from "anonymous viewer" here.
export type SimulatedActor =
  | { role: "unauthenticated" }
  | {
      role: "authenticated";
      userId: string;
      isAnonymous?: boolean;
      // Simulates a malformed/old-format JWT that's missing the
      // is_anonymous claim entirely (as opposed to carrying it with a
      // value) — used to test that policies fail closed on absent
      // identity signals rather than treating "no claim" as "trusted".
      omitAnonymousClaim?: boolean;
    };

export class RlsHarness {
  private client: pg.Client;

  constructor(private readonly dbUrl: string) {
    this.client = new pg.Client({ connectionString: dbUrl });
  }

  async connect() {
    await this.client.connect();
  }

  async close() {
    await this.client.end();
  }

  // Runs `fn` as whatever role the underlying connection authenticated as
  // (the stack's Postgres superuser - see supabase-test-stack.mjs's dbUrl),
  // with no `set local role`/JWT claim switch. Used only for schema-level
  // probes (e.g. creating a throwaway table to inspect its default
  // privileges) that no application role could perform. Same
  // always-rolled-back-transaction guarantee as `as()`.
  async asSuperuser<T>(fn: (query: pg.Client["query"]) => Promise<T>): Promise<T> {
    await this.client.query("begin");
    try {
      return await fn(this.client.query.bind(this.client));
    } finally {
      await this.client.query("rollback");
    }
  }

  // Runs `fn` with the connection acting as `actor`, inside a transaction
  // that's always rolled back afterwards (whether fn throws or not).
  async as<T>(actor: SimulatedActor, fn: (query: pg.Client["query"]) => Promise<T>): Promise<T> {
    await this.client.query("begin");
    try {
      if (actor.role === "unauthenticated") {
        await this.client.query("set local role anon");
        await this.client.query("select set_config('request.jwt.claims', '', true)");
      } else {
        await this.client.query(`set local role ${actor.role}`);
        const claims: Record<string, unknown> = { sub: actor.userId, role: actor.role };
        if (!actor.omitAnonymousClaim) {
          claims.is_anonymous = actor.isAnonymous ?? false;
        }
        await this.client.query("select set_config('request.jwt.claims', $1, true)", [
          JSON.stringify(claims),
        ]);
      }
      return await fn(this.client.query.bind(this.client));
    } finally {
      await this.client.query("rollback");
    }
  }
}
