"use client";

import { useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";

const ALLOWED_DOMAIN = "incept.agency";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">(
    "idle"
  );
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const normalized = email.trim().toLowerCase();
    if (!normalized.endsWith(`@${ALLOWED_DOMAIN}`)) {
      setStatus("error");
      setError(`Sign-in is restricted to @${ALLOWED_DOMAIN} email addresses.`);
      return;
    }

    setStatus("sending");
    const supabase = createClient();
    const { error: authError } = await supabase.auth.signInWithOtp({
      email: normalized,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
    });

    if (authError) {
      setStatus("error");
      setError(authError.message);
      return;
    }

    setStatus("sent");
  }

  return (
    <main className="flex flex-1 items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-xl border-[1.5px] border-ink bg-panel p-8">
        <h1 className="mb-1 text-base font-semibold tracking-tight text-ink">
          Incept Decision Canvas
        </h1>
        <p className="mb-6 text-xs text-[#6b6a82]">
          Sign in with your @{ALLOWED_DOMAIN} email to continue.
        </p>

        {status === "sent" ? (
          <p className="text-sm text-above">
            Check your inbox — we sent a sign-in link to {email}.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <input
              type="email"
              required
              placeholder={`you@${ALLOWED_DOMAIN}`}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="rounded-md border border-line px-3 py-2 text-sm text-ink outline-none focus:border-ink"
            />
            <button
              type="submit"
              disabled={status === "sending"}
              className="rounded-md bg-ink px-3 py-2.5 text-xs font-semibold uppercase tracking-wide text-white disabled:opacity-60"
            >
              {status === "sending" ? "Sending link..." : "Send sign-in link"}
            </button>
            {status === "error" && error ? (
              <p className="text-xs text-cut">{error}</p>
            ) : null}
          </form>
        )}
      </div>
    </main>
  );
}
