// Vendor-neutral structured logging baseline (Stage A). Emits single-line
// JSON to stdout/stderr with a timestamp, level, message, optional
// correlation id (see src/proxy.ts, which stamps `x-request-id` on every
// request), and arbitrary structured metadata. No external APM/monitoring
// vendor is wired up here by design — swap the `write` function for a real
// sink later without touching call sites.

export type LogLevel = "info" | "warn" | "error";

export type LogMeta = Record<string, unknown>;

interface LogEntry {
  level: LogLevel;
  message: string;
  timestamp: string;
  correlationId?: string;
  [key: string]: unknown;
}

function write(level: LogLevel, message: string, meta?: LogMeta) {
  const entry: LogEntry = {
    level,
    message,
    timestamp: new Date().toISOString(),
    ...meta,
  };

  const line = JSON.stringify(entry);
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  info: (message: string, meta?: LogMeta) => write("info", message, meta),
  warn: (message: string, meta?: LogMeta) => write("warn", message, meta),
  error: (message: string, meta?: LogMeta) => write("error", message, meta),
};

export const CORRELATION_HEADER = "x-request-id";

// Always generates a fresh correlation id server-side. Deliberately ignores
// whatever value (if any) the incoming request already carries in
// CORRELATION_HEADER — a client can trivially set an arbitrary
// `x-request-id` header, and there is no trusted upstream proxy configured
// yet that strips/re-sets it before a request reaches this app. Trusting an
// unvalidated client-supplied value would let a client spoof or collide
// correlation ids used to tie log lines together.
//
// If a trusted proxy is introduced later (one that's configured to strip
// any inbound `x-request-id` and set its own before forwarding), this is
// the single place to start reading `incomingHeaders` again.
export function resolveCorrelationId(
  incomingHeaders: { get(name: string): string | null }
): string {
  void incomingHeaders;
  return crypto.randomUUID();
}
