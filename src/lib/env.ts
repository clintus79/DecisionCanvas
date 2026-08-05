import { z } from "zod";

// Fails fast with a readable message when required env vars are missing or
// malformed, instead of surfacing as an obscure runtime crash inside a
// Supabase client call (e.g. `createClient(undefined, undefined)`).
const envSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url({
    message: "NEXT_PUBLIC_SUPABASE_URL must be a valid URL (see .env.local.example)",
  }),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1, {
    message: "NEXT_PUBLIC_SUPABASE_ANON_KEY is required (see .env.local.example)",
  }),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;

export function getEnv(): Env {
  if (cached) return cached;

  const parsed = envSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });

  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`);
    throw new Error(
      `Invalid or missing environment variables:\n${issues.join("\n")}\n\nCopy .env.local.example to .env.local and fill in your Supabase project's API settings.`
    );
  }

  cached = parsed.data;
  return cached;
}
