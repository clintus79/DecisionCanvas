-- Figma-style comment threads, scoped per zone (not arbitrary x/y pins -
-- keeps positioning/scrolling simple while still letting Clint leave notes
-- on a specific zone). Same RLS shape as zone_tags: owner full access via
-- zones+sessions join, templates team-readable, no anon/viewer access
-- (comments are an internal working-notes tool, not part of what a
-- read-only client viewer sees).

create table public.zone_comments (
  id uuid primary key default gen_random_uuid(),
  zone_id uuid not null references public.zones (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null,
  body text not null,
  resolved boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index zone_comments_zone_id_idx on public.zone_comments (zone_id);

alter table public.zone_comments enable row level security;

create policy "zone_comments: owner full access" on public.zone_comments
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

create policy "zone_comments: templates team-readable" on public.zone_comments
  for select to authenticated
  using (
    exists (
      select 1 from public.zones z
      join public.sessions s on s.id = z.session_id
      where z.id = zone_comments.zone_id and s.is_template = true
    )
  );

create trigger zone_comments_set_updated_at before update on public.zone_comments
  for each row execute function public.set_updated_at();
