-- Promotes "client" from a repeated text field to a real entity (needed for
-- clean rename/archive/delete), adds archive + manual sort ordering to
-- projects and pages (sessions), adds hierarchical sub-pages, and a simple
-- editable version label per page.

-- ---------------------------------------------------------------------------
-- clients
-- ---------------------------------------------------------------------------
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  sort_order int not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.clients enable row level security;

create policy "clients: owner full access" on public.clients
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

create trigger clients_set_updated_at before update on public.clients
  for each row execute function public.set_updated_at();

-- Backfill: one client row per distinct client_name already in use, owned
-- by whoever created that client's earliest project.
insert into public.clients (owner_id, name, created_at)
select distinct on (client_name) owner_id, client_name, created_at
from public.projects
order by client_name, created_at asc;

-- ---------------------------------------------------------------------------
-- projects: client_id replaces client_name, plus archive + sort_order
-- ---------------------------------------------------------------------------
alter table public.projects add column client_id uuid references public.clients (id) on delete cascade;

update public.projects p
set client_id = c.id
from public.clients c
where c.name = p.client_name;

alter table public.projects alter column client_id set not null;
alter table public.projects drop column client_name;

alter table public.projects add column sort_order int not null default 0;
alter table public.projects add column archived_at timestamptz;

with ranked as (
  select id, row_number() over (partition by client_id order by created_at asc) - 1 as rn
  from public.projects
)
update public.projects p set sort_order = ranked.rn from ranked where ranked.id = p.id;

-- ---------------------------------------------------------------------------
-- sessions (pages): archive, sort_order, sub-pages, simple version label
-- ---------------------------------------------------------------------------
alter table public.sessions add column sort_order int not null default 0;
alter table public.sessions add column archived_at timestamptz;
alter table public.sessions add column version text not null default 'v1';
alter table public.sessions add column parent_session_id uuid references public.sessions (id) on delete cascade;

create index sessions_parent_session_id_idx on public.sessions (parent_session_id);

with ranked as (
  select id, row_number() over (
    partition by project_id, parent_session_id order by created_at asc
  ) - 1 as rn
  from public.sessions
)
update public.sessions s set sort_order = ranked.rn from ranked where ranked.id = s.id;
