import { describe, expect, it, beforeEach, vi } from "vitest";

async function importFreshEnvModule() {
  vi.resetModules();
  return import("@/lib/env");
}

describe("getEnv", () => {
  const ORIGINAL_ENV = { ...process.env };

  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  });

  it("returns parsed values when both vars are present and valid", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key-value";

    const { getEnv } = await importFreshEnvModule();
    expect(getEnv()).toEqual({
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key-value",
    });
  });

  it("throws a readable error when the URL is missing", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key-value";

    const { getEnv } = await importFreshEnvModule();
    expect(() => getEnv()).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
  });

  it("throws a readable error when the URL is malformed", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "not-a-url";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key-value";

    const { getEnv } = await importFreshEnvModule();
    expect(() => getEnv()).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
  });

  it("throws a readable error when the anon key is missing", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";

    const { getEnv } = await importFreshEnvModule();
    expect(() => getEnv()).toThrow(/NEXT_PUBLIC_SUPABASE_ANON_KEY/);
  });

  it("caches the result across calls", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key-value";

    const { getEnv } = await importFreshEnvModule();
    const first = getEnv();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://changed.supabase.co";
    const second = getEnv();
    expect(second).toBe(first);
  });
});
