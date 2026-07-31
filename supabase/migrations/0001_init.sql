-- NeuroDesign™ Decision Canvas — initial schema
-- Run via `supabase db push` (or paste into the Supabase SQL editor) against a
-- fresh Supabase project. See supabase/README.md for setup steps.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- profiles: 1:1 mirror of auth.users, holds app-facing fields.
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  name text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles: select own" on public.profiles
  for select using (auth.uid() = id);

create policy "profiles: update own" on public.profiles
  for update using (auth.uid() = id);

-- Signup domain restriction + profile creation. Enforced here (not just
-- client-side) because RLS/client checks are not a security boundary.
-- Anonymous sign-ins (used only by the read-only share viewer, see
-- redeem_share_token() further down) are exempt from the domain check and
-- get no profile row — they're not NeuroDesign staff accounts.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.is_anonymous then
    return new;
  end if;

  if new.email !~* '^[^@]+@neurodesign\.consulting$' then
    raise exception 'Signups are restricted to @neurodesign.consulting email addresses.';
  end if;

  insert into public.profiles (id, email, name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'name', new.email));

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- projects
-- ---------------------------------------------------------------------------
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  client_name text not null,
  title text not null,
  -- Convenience prefill only (not authoritative) for the "new session"
  -- variation list — the authoritative, editable set lives on each session
  -- (see `variations` below) so templates (which have no project) can carry
  -- their own variations too.
  default_variation_names text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.projects enable row level security;

create policy "projects: owner full access" on public.projects
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

-- ---------------------------------------------------------------------------
-- sessions — one "session" = one instance of the decision canvas.
-- A session with project_id null and is_template true is a reusable template.
-- ---------------------------------------------------------------------------
create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  is_template boolean not null default false,
  above_fold_cap int not null default 2,
  sharing_enabled boolean not null default false,
  share_token uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sessions_template_has_no_project
    check (not is_template or project_id is null)
);

create unique index sessions_share_token_idx on public.sessions (share_token);

alter table public.sessions enable row level security;

create policy "sessions: owner full access" on public.sessions
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

-- Templates are a shared team library (brief: "NeuroDesign will run this workshop
-- format repeatedly across different clients") — any signed-in NeuroDesign staff
-- member can read (not write) another staff member's saved templates so they
-- can start a new session from it. Regular client sessions stay owner-only.
create policy "sessions: templates team-readable" on public.sessions
  for select to authenticated
  using (is_template = true);

-- ---------------------------------------------------------------------------
-- session_viewer_grants — records that an (anonymous) viewer successfully
-- redeemed a share link. This is what actually gates anon read access below
-- (NOT a bare `sharing_enabled = true` check, which would let anyone with
-- the public anon key read every shared session across every client, not
-- just the one they have a link to). See redeem_share_token() further down.
-- ---------------------------------------------------------------------------
create table public.session_viewer_grants (
  session_id uuid not null references public.sessions (id) on delete cascade,
  viewer_id uuid not null references auth.users (id) on delete cascade,
  granted_at timestamptz not null default now(),
  primary key (session_id, viewer_id)
);

alter table public.session_viewer_grants enable row level security;

create policy "session_viewer_grants: viewer select own" on public.session_viewer_grants
  for select using (viewer_id = auth.uid());

-- NOT an inline `exists (select 1 from sessions ...)` subquery here: sessions
-- has its own "viewer read granted" policy that queries this table, so an
-- inline subquery here would create a two-table RLS evaluation cycle
-- ("infinite recursion detected in policy for relation sessions"). Routing
-- the ownership check through a SECURITY DEFINER function makes that inner
-- query run as the function's (RLS-bypassing) owner instead of re-entering
-- sessions' own policies.
create function public.is_session_owner(p_session_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.sessions s where s.id = p_session_id and s.owner_id = auth.uid()
  );
$$;

grant execute on function public.is_session_owner(uuid) to authenticated;

create policy "session_viewer_grants: owner full access" on public.session_viewer_grants
  for all using (public.is_session_owner(session_id))
  with check (public.is_session_owner(session_id));

create policy "sessions: viewer read granted" on public.sessions
  for select to authenticated
  using (
    exists (
      select 1 from public.session_viewer_grants g
      where g.session_id = id and g.viewer_id = auth.uid()
    )
  );

-- Requires the caller to hold a real (if anonymous) Supabase auth session —
-- the client must call supabase.auth.signInAnonymously() before this, which
-- requires "Anonymous sign-ins" enabled in Supabase Auth settings. Validates
-- the token server-side and records a grant; the token itself is never a
-- usable filter against the tables directly (see policies above/below).
create function public.redeem_share_token(p_token uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Must be signed in (anonymous sign-in is fine) to redeem a share link.';
  end if;

  select id into v_session_id
  from public.sessions
  where share_token = p_token and sharing_enabled = true;

  if v_session_id is null then
    raise exception 'This share link is invalid or sharing has been turned off.';
  end if;

  insert into public.session_viewer_grants (session_id, viewer_id)
  values (v_session_id, auth.uid())
  on conflict (session_id, viewer_id) do update set granted_at = now();

  return v_session_id;
end;
$$;

grant execute on function public.redeem_share_token(uuid) to anon, authenticated;

-- Turning sharing off or regenerating the token immediately revokes
-- everyone who previously redeemed the old link, not just future lookups.
create function public.revoke_viewer_grants_on_share_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (new.sharing_enabled = false and old.sharing_enabled = true)
     or (new.share_token is distinct from old.share_token) then
    delete from public.session_viewer_grants where session_id = new.id;
  end if;
  return new;
end;
$$;

create trigger sessions_revoke_viewer_grants
  after update on public.sessions
  for each row execute function public.revoke_viewer_grants_on_share_change();

-- ---------------------------------------------------------------------------
-- variations — named per session (see comment on projects.default_variation_names)
-- ---------------------------------------------------------------------------
create table public.variations (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  name text not null,
  sort_order int not null default 0
);

alter table public.variations enable row level security;

create policy "variations: owner full access" on public.variations
  for all using (
    exists (select 1 from public.sessions s where s.id = session_id and s.owner_id = auth.uid())
  ) with check (
    exists (select 1 from public.sessions s where s.id = session_id and s.owner_id = auth.uid())
  );

create policy "variations: templates team-readable" on public.variations
  for select to authenticated
  using (
    exists (select 1 from public.sessions s where s.id = session_id and s.is_template = true)
  );

create policy "variations: viewer read granted" on public.variations
  for select to authenticated
  using (
    exists (
      select 1 from public.session_viewer_grants g
      where g.session_id = variations.session_id and g.viewer_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- zones
-- ---------------------------------------------------------------------------
create table public.zones (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  key text not null,
  title text not null,
  description text not null default '',
  zone_type text not null default 'builtin' check (zone_type in ('builtin', 'custom')),
  sort_order int not null default 0,
  template_sort_order int not null default 0,
  is_core boolean not null default false,
  -- subset of ('above','lower','dupe','cut') this zone's dropdown offers.
  -- e.g. Practical info omits 'cut' (mandatory content, placement-only).
  allowed_tags text[] not null default array['above', 'lower', 'dupe', 'cut'],
  -- ordered wireframe "furniture" blocks, e.g.
  -- [{"type":"text","variant":"lg","content":"Product name"}, {"type":"badge","content":"In stock"}, ...]
  example_content jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique (session_id, key)
);

alter table public.zones enable row level security;

create policy "zones: owner full access" on public.zones
  for all using (
    exists (select 1 from public.sessions s where s.id = session_id and s.owner_id = auth.uid())
  ) with check (
    exists (select 1 from public.sessions s where s.id = session_id and s.owner_id = auth.uid())
  );

create policy "zones: templates team-readable" on public.zones
  for select to authenticated
  using (
    exists (select 1 from public.sessions s where s.id = session_id and s.is_template = true)
  );

create policy "zones: viewer read granted" on public.zones
  for select to authenticated
  using (
    exists (
      select 1 from public.session_viewer_grants g
      where g.session_id = zones.session_id and g.viewer_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- zone_variation_scope — absence of any row for a zone = visible in all variations
-- ---------------------------------------------------------------------------
create table public.zone_variation_scope (
  zone_id uuid not null references public.zones (id) on delete cascade,
  variation_id uuid not null references public.variations (id) on delete cascade,
  primary key (zone_id, variation_id)
);

alter table public.zone_variation_scope enable row level security;

create policy "zone_variation_scope: owner full access" on public.zone_variation_scope
  for all using (
    exists (
      select 1 from public.zones z
      join public.sessions s on s.id = z.session_id
      where z.id = zone_id and s.owner_id = auth.uid()
    )
  ) with check (
    exists (
      select 1 from public.zones z
      join public.sessions s on s.id = z.session_id
      where z.id = zone_id and s.owner_id = auth.uid()
    )
  );

create policy "zone_variation_scope: templates team-readable" on public.zone_variation_scope
  for select to authenticated
  using (
    exists (
      select 1 from public.zones z
      join public.sessions s on s.id = z.session_id
      where z.id = zone_variation_scope.zone_id and s.is_template = true
    )
  );

create policy "zone_variation_scope: viewer read granted" on public.zone_variation_scope
  for select to authenticated
  using (
    exists (
      select 1 from public.zones z
      join public.session_viewer_grants g on g.session_id = z.session_id
      where z.id = zone_variation_scope.zone_id and g.viewer_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- zone_tags — current tag state, one row per zone
-- ---------------------------------------------------------------------------
create table public.zone_tags (
  zone_id uuid primary key references public.zones (id) on delete cascade,
  tag text check (tag in ('above', 'lower', 'dupe', 'cut')),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id)
);

alter table public.zone_tags enable row level security;

create policy "zone_tags: owner full access" on public.zone_tags
  for all using (
    exists (
      select 1 from public.zones z
      join public.sessions s on s.id = z.session_id
      where z.id = zone_id and s.owner_id = auth.uid()
    )
  ) with check (
    exists (
      select 1 from public.zones z
      join public.sessions s on s.id = z.session_id
      where z.id = zone_id and s.owner_id = auth.uid()
    )
  );

create policy "zone_tags: viewer read granted" on public.zone_tags
  for select to authenticated
  using (
    exists (
      select 1 from public.zones z
      join public.session_viewer_grants g on g.session_id = z.session_id
      where z.id = zone_tags.zone_id and g.viewer_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- decisions — Zone-1-style micro-decisions and any zone's nested sub-decisions
-- ---------------------------------------------------------------------------
create table public.decisions (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  key text not null,
  label text not null,
  -- when set, this decision is a child of that zone (matched by zones.key
  -- within the same session): zone cut -> this decision forced to its
  -- is_cut_equivalent option and its control disabled. Generalizes the
  -- prototype's hardcoded Trust -> Reviews/Awards lock to any zone.
  parent_zone_key text,
  -- [{"value":"include","label":"Include","color_token":"above","is_cut_equivalent":false},
  --  {"value":"cut","label":"Cut","color_token":"cut","is_cut_equivalent":true}]
  options jsonb not null default '[]'::jsonb,
  value text,
  sort_order int not null default 0,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id),
  unique (session_id, key)
);

alter table public.decisions
  add constraint decisions_parent_zone_fk
  foreign key (session_id, parent_zone_key) references public.zones (session_id, key) on delete set null;

alter table public.decisions enable row level security;

create policy "decisions: owner full access" on public.decisions
  for all using (
    exists (select 1 from public.sessions s where s.id = session_id and s.owner_id = auth.uid())
  ) with check (
    exists (select 1 from public.sessions s where s.id = session_id and s.owner_id = auth.uid())
  );

create policy "decisions: templates team-readable" on public.decisions
  for select to authenticated
  using (
    exists (select 1 from public.sessions s where s.id = session_id and s.is_template = true)
  );

create policy "decisions: viewer read granted" on public.decisions
  for select to authenticated
  using (
    exists (
      select 1 from public.session_viewer_grants g
      where g.session_id = decisions.session_id and g.viewer_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------
create function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger projects_set_updated_at before update on public.projects
  for each row execute function public.set_updated_at();

create trigger sessions_set_updated_at before update on public.sessions
  for each row execute function public.set_updated_at();

create trigger zone_tags_set_updated_at before update on public.zone_tags
  for each row execute function public.set_updated_at();

create trigger decisions_set_updated_at before update on public.decisions
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Realtime: the read-only viewer subscribes to Postgres Changes on these
-- three tables (see brief's Tier-1 live-sync requirement). The live cursor
-- itself uses a separate ephemeral Broadcast channel keyed by session id and
-- never touches these tables.
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table public.zones;
alter publication supabase_realtime add table public.zone_tags;
alter publication supabase_realtime add table public.decisions;
