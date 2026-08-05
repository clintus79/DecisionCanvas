import { describe, expect, it } from "vitest";
import { resolveCorrelationId } from "@/lib/logger";

describe("resolveCorrelationId", () => {
  it("ignores a spoofed incoming x-request-id and generates a fresh one", () => {
    const spoofed = "00000000-0000-0000-0000-000000000000";
    const incoming = new Headers({ "x-request-id": spoofed });

    const result = resolveCorrelationId(incoming);

    expect(result).not.toBe(spoofed);
    expect(result).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  });

  it("generates a fresh id even when no incoming header is present", () => {
    const incoming = new Headers();

    const result = resolveCorrelationId(incoming);

    expect(result).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  });

  it("generates a different id on every call, even with the same spoofed input", () => {
    const spoofed = "11111111-1111-1111-1111-111111111111";
    const incoming = new Headers({ "x-request-id": spoofed });

    const first = resolveCorrelationId(incoming);
    const second = resolveCorrelationId(incoming);

    expect(first).not.toBe(second);
    expect(first).not.toBe(spoofed);
    expect(second).not.toBe(spoofed);
  });
});
