# Supabase setup

This project doesn't have a live Supabase project wired up yet — that's an
account-creation step only Clint can do. Steps:

1. Create a project at https://supabase.com/dashboard (any org/region is fine
   for an internal tool this size — the free tier covers it).
2. **Auth settings** (Authentication -> Sign In / Providers):
   - Enable **Email** provider, with "Confirm email" using the magic-link /
     OTP flow (this app uses `signInWithOtp`, not passwords).
   - Enable **Anonymous sign-ins** — required for the read-only share viewer
     at `/view/[shareToken]` (see `0001_init.sql`'s `session_viewer_grants` /
     `redeem_share_token` for why: it's what makes "unguessable link is the
     access control" actually secure instead of exposing every shared
     session to anyone holding the public anon key).
   - Add `http://localhost:3000/auth/callback` and your future production
     URL's `/auth/callback` to **Redirect URLs**.
3. **Run the migrations**, in order, via the SQL editor (or `supabase db
   push` if you set up the CLI and link the project):
   - `migrations/0001_init.sql` — schema, RLS, triggers.
   - Sign in to the app once with a `@neurodesign.consulting` email so a
     `profiles` row exists.
   - `migrations/0002_seed_template.sql` — seeds the "Standard PDP Decision
     Framework" template (the SMEG zones from the prototype) owned by that
     profile. Safe to re-run.
4. Copy `.env.local.example` to `.env.local` and fill in the URL + anon key
   from Project Settings -> API.
5. Once the project is linked, regenerate `src/lib/supabase/types.ts` (which
   is currently hand-written to match the migrations) with:
   ```
   supabase gen types typescript --linked > src/lib/supabase/types.ts
   ```
   and diff it against the hand-written version before overwriting.

Realtime: `0001_init.sql` already adds `zones`, `zone_tags`, and `decisions`
to the `supabase_realtime` publication for the live-viewer sync — no extra
dashboard step needed there.
