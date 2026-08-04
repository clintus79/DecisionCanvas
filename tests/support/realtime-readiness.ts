// Black-box Realtime readiness probe, run once from Playwright global setup
// before any spec starts (see playwright-global-setup.ts).
//
// Why this exists: tests/e2e/realtime.spec.ts previously failed 4/4 times
// when run alone against a fresh disposable stack, and passed 10/10 times
// once other specs had already given the local Realtime container a few
// seconds of real uptime first. The container's own Docker health check
// passes before its internal cluster/tenant convergence has actually
// finished, so a Postgres Changes subscription opened too soon after boot
// can ack ("Subscribed to PostgreSQL") without ever receiving change
// events. Relying on spec ordering to dodge that window is not an
// acceptable readiness mechanism - it breaks under a changed run order,
// `--grep`/sharded runs, or future parallelism. This probe makes the
// dependency explicit and blocking instead: global setup does not hand
// control to any spec until a real end-to-end Postgres Changes round trip
// has been observed to work.
//
// Design choices, and why:
//   - The SUBSCRIBING side uses a genuine local anonymous viewer that
//     redeems the fixture's real share token via the real
//     redeem_share_token() RPC - the exact same code path
//     tests/e2e/realtime.spec.ts's viewer uses - so this is a faithful
//     black-box check of the real subscription path, not a synthetic
//     stand-in.
//   - The WRITING side uses a direct Postgres connection (the same
//     superuser connection pattern tests/fixtures/build-fixtures.ts already
//     uses for owner-equivalent writes), rather than round-tripping through
//     a real owner auth session, since authenticating as the fixture owner
//     normally means the magic-link/Mailpit flow - too slow for a
//     retried startup probe, and unnecessary here: what this probe needs to
//     prove is that a change lands in the WAL and is authorized/delivered
//     to a correctly-entitled Realtime subscriber, not that the owner sign-in
//     flow works (that's covered separately and thoroughly by the real e2e
//     suite).
//   - It reuses the fixture's existing "Trust signals" zone/zone_tags row
//     rather than inserting new probe-only schema, per the instruction to
//     use only the local fixture schema. It always restores the row's
//     original value in a `finally`, whether the probe succeeded or not, so
//     it leaves no observable trace for the specs that run afterward.

import pg from "pg";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

export interface RealtimeReadinessOptions {
  apiUrl: string;
  anonKey: string;
  dbUrl: string;
  shareToken: string;
  zoneId: string;
  log?: (msg: string) => void;
  overallDeadlineMs?: number;
  perAttemptTimeoutMs?: number;
}

const LEGAL_TAGS = ["above", "lower", "cut"] as const;

export async function waitForRealtimeReady({
  apiUrl,
  anonKey,
  dbUrl,
  shareToken,
  zoneId,
  log = () => {},
  overallDeadlineMs = 45_000,
  perAttemptTimeoutMs = 8_000,
}: RealtimeReadinessOptions): Promise<void> {
  const deadline = Date.now() + overallDeadlineMs;
  let attempt = 0;
  let lastError: unknown;

  while (Date.now() < deadline) {
    attempt++;
    try {
      await probeOnce({ apiUrl, anonKey, dbUrl, shareToken, zoneId, log, attempt, timeoutMs: perAttemptTimeoutMs });
      log(`[realtime readiness] converged on attempt ${attempt}`);
      return;
    } catch (err) {
      lastError = err;
      log(`[realtime readiness] attempt ${attempt} failed: ${(err as Error).message}`);
    }
  }

  throw new Error(
    `[realtime readiness] did not converge within ${overallDeadlineMs}ms after ${attempt} attempt(s). ` +
      `Last error: ${(lastError as Error)?.message ?? "unknown"}`
  );
}

async function probeOnce({
  apiUrl,
  anonKey,
  dbUrl,
  shareToken,
  zoneId,
  log,
  attempt,
  timeoutMs,
}: Required<Omit<RealtimeReadinessOptions, "overallDeadlineMs" | "perAttemptTimeoutMs">> & {
  attempt: number;
  timeoutMs: number;
}): Promise<void> {
  const viewer = createSupabaseClient(apiUrl, anonKey);
  const { error: signInError } = await viewer.auth.signInAnonymously();
  if (signInError) throw new Error(`probe sign-in failed: ${signInError.message}`);

  const { error: redeemError } = await viewer.rpc("redeem_share_token", { p_token: shareToken });
  if (redeemError) throw new Error(`probe redeem_share_token failed: ${redeemError.message}`);

  const pgClient = new pg.Client({ connectionString: dbUrl });
  await pgClient.connect();

  try {
    const current = await pgClient.query<{ tag: string | null }>(
      "select tag from public.zone_tags where zone_id = $1",
      [zoneId]
    );
    const originalTag = current.rows[0]?.tag ?? "above";
    const probeTag = LEGAL_TAGS.find((t) => t !== originalTag)!;

    try {
      await new Promise<void>((resolve, reject) => {
        let settled = false;
        const settle = (fn: () => void) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          viewer.removeChannel(channel);
          fn();
        };

        const timer = setTimeout(() => {
          settle(() => reject(new Error(`no matching change event within ${timeoutMs}ms of SUBSCRIBED`)));
        }, timeoutMs);

        const channel = viewer
          .channel(`realtime-readiness-probe-${attempt}-${Date.now()}`)
          .on(
            "postgres_changes",
            { event: "UPDATE", schema: "public", table: "zone_tags", filter: `zone_id=eq.${zoneId}` },
            (payload) => {
              const newTag = (payload.new as { tag?: string }).tag;
              if (newTag === probeTag) settle(() => resolve());
            }
          )
          .subscribe((status) => {
            if (status === "SUBSCRIBED") {
              log(`[realtime readiness] attempt ${attempt}: subscribed, performing probe mutation`);
              pgClient
                .query("update public.zone_tags set tag = $1 where zone_id = $2", [probeTag, zoneId])
                .catch((err) => settle(() => reject(err)));
            } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
              settle(() => reject(new Error(`channel status: ${status}`)));
            }
          });
      });
    } finally {
      // Always restore the fixture row, whether the probe converged or not.
      await pgClient
        .query("update public.zone_tags set tag = $1 where zone_id = $2", [originalTag, zoneId])
        .catch(() => {});
    }
  } finally {
    await pgClient.end().catch(() => {});
    await viewer.auth.signOut().catch(() => {});
  }
}
